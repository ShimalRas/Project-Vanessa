"""Optional uvicorn factory: uvicorn vanessa.main:create_app --factory."""

from vanessa.api.app import create_app

__all__ = ["create_app"]
