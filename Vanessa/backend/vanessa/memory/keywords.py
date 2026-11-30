import re

from vanessa.memory.records import normalize

STOPWORDS = set(
    """a an and are as at be been but by did do does for from had has have
how i in is it me my of on or our that the their them there these they this those
to told tell us was we were what when where which who why will with would you your
want about please remember know said say""".split()
)
ALIASES = {
    "interface": {"avatar", "desktop", "frontend", "ui"},
    "ui": {"interface", "avatar", "desktop", "frontend"},
    "avatar": {"interface", "desktop", "animated", "character"},
    "frontend": {"interface", "desktop", "ui"},
    "voice": {"speech", "tts", "microphone"},
    "speech": {"voice", "tts"},
}


def query_terms(query: str) -> tuple[set[str], set[str]]:
    if not query.strip() or len(query) > 500:
        raise ValueError("Memory search query must contain 1 to 500 characters.")
    original = {
        word
        for word in re.findall(r"\w+", normalize(query))
        if len(word) >= 2 and word not in STOPWORDS
    }
    expanded = set().union(*(ALIASES.get(word, set()) for word in original)) if original else set()
    return original, expanded - original
