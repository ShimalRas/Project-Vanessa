"""On-demand local metrics; no background agent, elevation, screen or keyboard access."""

import csv
import ctypes
import io
import os
import platform
import shutil
import subprocess
import time
from pathlib import Path
from threading import Lock

from vanessa.memory.models import timestamp


class Telemetry:
    def __init__(self, home):
        self.home = home
        self.previous = None
        self.cached = None
        self.at = 0.0
        self.lock = Lock()
        self.gpu_at = 0.0
        self.gpu = None

    @staticmethod
    def windows_sample():
        if os.name != "nt":
            return {
                "cpu_percent": None,
                "ram": None,
                "uptime_seconds": None,
                "battery": None,
                "cpu_times": None,
            }
        from ctypes import wintypes

        kernel = ctypes.WinDLL("kernel32", use_last_error=True)

        class Memory(ctypes.Structure):
            _fields_ = [("length", wintypes.DWORD), ("load", wintypes.DWORD)] + [
                (name, ctypes.c_ulonglong)
                for name in [
                    "total",
                    "available",
                    "page_total",
                    "page_available",
                    "virtual_total",
                    "virtual_available",
                    "extended",
                ]
            ]

        memory = Memory()
        memory.length = ctypes.sizeof(memory)
        kernel.GlobalMemoryStatusEx.argtypes = [ctypes.POINTER(Memory)]
        kernel.GlobalMemoryStatusEx.restype = wintypes.BOOL
        ram = None
        if kernel.GlobalMemoryStatusEx(ctypes.byref(memory)):
            ram = {
                "total_bytes": memory.total,
                "used_bytes": memory.total - memory.available,
                "percent": float(memory.load),
            }
        idle, kern, user = wintypes.FILETIME(), wintypes.FILETIME(), wintypes.FILETIME()
        kernel.GetSystemTimes.argtypes = [ctypes.POINTER(wintypes.FILETIME)] * 3
        kernel.GetSystemTimes.restype = wintypes.BOOL
        times = None
        if kernel.GetSystemTimes(ctypes.byref(idle), ctypes.byref(kern), ctypes.byref(user)):

            def value(f):
                return (f.dwHighDateTime << 32) | f.dwLowDateTime

            times = (value(idle), value(kern) + value(user))
        kernel.GetTickCount64.restype = ctypes.c_ulonglong

        class Power(ctypes.Structure):
            _fields_ = [
                ("ac", ctypes.c_ubyte),
                ("flags", ctypes.c_ubyte),
                ("percent", ctypes.c_ubyte),
                ("saver", ctypes.c_ubyte),
                ("left", wintypes.DWORD),
                ("full", wintypes.DWORD),
            ]

        power = Power()
        kernel.GetSystemPowerStatus.argtypes = [ctypes.POINTER(Power)]
        kernel.GetSystemPowerStatus.restype = wintypes.BOOL
        battery = None
        if (
            kernel.GetSystemPowerStatus(ctypes.byref(power))
            and power.flags not in {128, 255}
            and power.percent <= 100
        ):
            battery = {
                "percent": power.percent,
                "plugged_in": True if power.ac == 1 else False if power.ac == 0 else None,
            }
        return {
            "ram": ram,
            "uptime_seconds": kernel.GetTickCount64() / 1000,
            "battery": battery,
            "cpu_times": times,
        }

    @staticmethod
    def gpu_sample():
        candidates = [
            Path(os.environ.get("SYSTEMROOT", "C:/Windows")) / "System32/nvidia-smi.exe",
            Path(os.environ.get("ProgramFiles", "C:/Program Files"))
            / "NVIDIA Corporation/NVSMI/nvidia-smi.exe",
        ]
        exe = next((p for p in candidates if p.is_file()), None)
        if not exe:
            return {"available": False, "reason": "NVIDIA monitoring utility is unavailable."}
        try:
            proc = subprocess.run(
                [
                    str(exe),
                    "--query-gpu=name,utilization.gpu,memory.used,memory.total,temperature.gpu",
                    "--format=csv,noheader,nounits",
                ],
                capture_output=True,
                text=True,
                timeout=2,
                shell=False,
                creationflags=getattr(subprocess, "CREATE_NO_WINDOW", 0),
            )
            if proc.returncode or len(proc.stdout) > 4096:
                raise ValueError
            rows = list(csv.reader(io.StringIO(proc.stdout)))
            if not rows or len(rows[0]) != 5:
                raise ValueError
            name, load, used, total, temp = [v.strip() for v in rows[0]]

            def number(value, maximum):
                try:
                    value = float(value)
                    return value if 0 <= value <= maximum else None
                except ValueError:
                    return None

            return {
                "available": True,
                "name": name[:200],
                "percent": number(load, 100),
                "vram_used_mib": number(used, 1000000),
                "vram_total_mib": number(total, 1000000),
                "temperature_c": number(temp, 150),
            }
        except (OSError, ValueError, subprocess.TimeoutExpired) as exc:
            return {
                "available": False,
                "reason": "GPU metrics could not be read; no security settings were changed.",
                "blocked_by_policy": getattr(exc, "winerror", None) == 4551,
            }

    @staticmethod
    def process_sample():
        if os.name != "nt":
            return None
        from ctypes import wintypes

        class Counters(ctypes.Structure):
            _fields_ = [("cb", wintypes.DWORD), ("faults", wintypes.DWORD)] + [
                (key, ctypes.c_size_t)
                for key in [
                    "peak_working_set",
                    "working_set",
                    "peak_paged",
                    "paged",
                    "peak_nonpaged",
                    "nonpaged",
                    "pagefile",
                    "peak_pagefile",
                    "private",
                ]
            ]

        counters = Counters()
        counters.cb = ctypes.sizeof(counters)
        kernel = ctypes.WinDLL("kernel32")
        kernel.GetCurrentProcess.restype = wintypes.HANDLE
        psapi = ctypes.WinDLL("psapi")
        psapi.GetProcessMemoryInfo.argtypes = [
            wintypes.HANDLE,
            ctypes.POINTER(Counters),
            wintypes.DWORD,
        ]
        if not psapi.GetProcessMemoryInfo(
            kernel.GetCurrentProcess(), ctypes.byref(counters), counters.cb
        ):
            return None
        return {
            "pid": os.getpid(),
            "working_set_bytes": counters.working_set,
            "private_bytes": counters.private,
        }

    def sample(self):
        with self.lock:
            now = time.monotonic()
            if self.cached and now - self.at < 1:
                return self.cached
            started = now
            raw = self.windows_sample()
            cpu = None
            times = raw.pop("cpu_times", None)
            if times and self.previous:
                idle = times[0] - self.previous[0]
                total = times[1] - self.previous[1]
                if total > 0:
                    cpu = round(max(0, min(100, 100 * (total - idle) / total)), 1)
            self.previous = times
            try:
                disk = shutil.disk_usage(Path(self.home).anchor or self.home)
                storage = {
                    "total_bytes": disk.total,
                    "used_bytes": disk.used,
                    "percent": round(disk.used / disk.total * 100, 1),
                }
            except OSError:
                storage = None
            name = platform.processor() or None
            if os.name == "nt":
                try:
                    import winreg

                    with winreg.OpenKey(
                        winreg.HKEY_LOCAL_MACHINE, r"HARDWARE\DESCRIPTION\System\CentralProcessor\0"
                    ) as key:
                        name = winreg.QueryValueEx(key, "ProcessorNameString")[0].strip()
                except OSError:
                    pass
            if self.gpu is None or (
                now - self.gpu_at >= 5 and not self.gpu.get("blocked_by_policy")
            ):
                self.gpu = self.gpu_sample()
                self.gpu_at = now
            self.cached = {
                **raw,
                "sampled_at": timestamp(),
                "backend_process": self.process_sample(),
                "cpu_percent": cpu,
                "cpu_status": "measured"
                if cpu is not None
                else "Awaiting two CPU samples or unsupported platform",
                "cpu_model": name,
                "logical_cores": os.cpu_count(),
                "storage": storage,
                "gpu": self.gpu,
                "cpu_temperature_c": None,
                "temperature_status": "No reliable CPU temperature source configured",
                "source": "Windows system APIs and fixed NVIDIA read-only query"
                if os.name == "nt"
                else "Platform metrics unavailable; storage only",
                "collection_ms": round((time.monotonic() - started) * 1000, 2),
            }
            self.at = now
            return self.cached
