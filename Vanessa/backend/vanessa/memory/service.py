from __future__ import annotations

from collections.abc import Callable
from dataclasses import asdict, dataclass

from sqlalchemy import Engine, delete, or_, select, update
from sqlalchemy.orm import Session

from vanessa.core.errors import ConversationConflict, NotFoundError
from vanessa.memory.models import Conversation, Message, ModelUsage, timestamp
from vanessa.providers.base import ChatMessage, Completion


@dataclass(frozen=True)
class ConversationInfo:
    id: str
    title: str
    source: str
    created_at: str
    updated_at: str
    revision: int


def info(row: Conversation) -> ConversationInfo:
    return ConversationInfo(
        row.id, row.title, row.source, row.created_at, row.updated_at, row.revision
    )


class ConversationStore:
    """Fresh sessions per operation; no database lock is held during inference."""

    def __init__(self, engine: Engine):
        self.engine = engine

    def create(self, title: str = "New conversation", source: str = "terminal") -> ConversationInfo:
        title = title.strip()
        if not title or len(title) > 200:
            raise ValueError("Conversation title must contain 1 to 200 characters.")
        with Session(self.engine) as session, session.begin():
            conversation = Conversation(title=title, source=source)
            session.add(conversation)
            session.flush()
            return info(conversation)

    def get(self, conversation_id: str) -> ConversationInfo:
        with Session(self.engine) as session:
            row = session.get(Conversation, conversation_id)
            if row is None:
                raise NotFoundError("Conversation not found. Use 'vanessa sessions' to list IDs.")
            return info(row)

    def list(self, limit: int = 100, offset: int = 0, *, query: str = "") -> list[ConversationInfo]:
        statement = select(Conversation)
        if query.strip():
            query = query.strip()[:200]
            statement = statement.where(
                or_(
                    Conversation.title.icontains(query, autoescape=True),
                    select(Message.id)
                    .where(
                        Message.conversation_id == Conversation.id,
                        Message.content.icontains(query, autoescape=True),
                    )
                    .exists(),
                )
            )
        with Session(self.engine) as session:
            rows = session.scalars(
                statement.order_by(Conversation.updated_at.desc(), Conversation.id)
                .limit(limit)
                .offset(offset)
            )
            return [info(row) for row in rows]

    def rename(self, conversation_id: str, title: str) -> ConversationInfo:
        title = title.strip()
        if not title or len(title) > 200:
            raise ValueError("Conversation title must contain 1 to 200 characters.")
        with Session(self.engine) as session, session.begin():
            row = session.get(Conversation, conversation_id)
            if row is None:
                raise NotFoundError("Conversation not found.")
            row.title = title
            row.updated_at = timestamp()
            session.flush()
            return info(row)

    def snapshot(self, conversation_id: str, turns: int) -> tuple[int, list[ChatMessage]]:
        with Session(self.engine) as session, session.begin():
            # Re-read revision after history: if a writer intervenes, reject this
            # snapshot rather than sending a mixed conversation to the model.
            row = session.get(Conversation, conversation_id)
            if row is None:
                raise NotFoundError("Conversation not found.")
            revision = row.revision
            rows = (
                list(
                    session.scalars(
                        select(Message)
                        .where(Message.conversation_id == conversation_id)
                        .order_by(Message.id.desc())
                        .limit(turns * 2)
                    )
                )
                if turns
                else []
            )
            current = session.scalar(
                select(Conversation.revision).where(Conversation.id == conversation_id)
            )
            if current != revision:
                raise ConversationConflict("Conversation changed. Retry your message.")
            return revision, [ChatMessage(row.role, row.content) for row in reversed(rows)]

    def save_turn(
        self,
        conversation_id: str,
        revision: int,
        user: str,
        reply: Completion,
        source: str,
        *,
        record_usage: bool = True,
        on_saved: Callable[[Session, Message], None] | None = None,
        assistant_source: str | None = None,
    ) -> None:
        with Session(self.engine) as session, session.begin():
            result = session.execute(
                update(Conversation)
                .where(Conversation.id == conversation_id, Conversation.revision == revision)
                .values(revision=revision + 1, updated_at=timestamp())
            )
            if result.rowcount != 1:
                raise ConversationConflict(
                    "Conversation changed or was deleted while generating. "
                    "This turn was not saved; retry your message."
                )
            user_message = Message(
                conversation_id=conversation_id, role="user", content=user, source=source
            )
            session.add_all(
                [
                    user_message,
                    Message(
                        conversation_id=conversation_id,
                        role="assistant",
                        content=reply.content,
                        source=assistant_source or ("ollama" if record_usage else "local-memory"),
                    ),
                ]
            )
            if record_usage:
                session.add(
                    ModelUsage(
                        conversation_id=conversation_id,
                        model=reply.model,
                        input_tokens=reply.input_tokens,
                        output_tokens=reply.output_tokens,
                        duration_ms=reply.duration_ms,
                    )
                )
            session.flush()
            if on_saved:
                on_saved(session, user_message)

    def export(self, conversation_id: str) -> dict:
        with Session(self.engine) as session, session.begin():
            row = session.get(Conversation, conversation_id)
            if row is None:
                raise NotFoundError("Conversation not found.")
            messages = session.scalars(
                select(Message)
                .where(Message.conversation_id == conversation_id)
                .order_by(Message.id)
            )
            usage = session.scalars(
                select(ModelUsage)
                .where(ModelUsage.conversation_id == conversation_id)
                .order_by(ModelUsage.id)
            )
            return {
                "conversation": asdict(info(row)),
                "messages": [
                    {
                        "id": m.id,
                        "role": m.role,
                        "content": m.content,
                        "source": m.source,
                        "created_at": m.created_at,
                    }
                    for m in messages
                ],
                "usage": [
                    {
                        "provider": u.provider,
                        "model": u.model,
                        "input_tokens": u.input_tokens,
                        "output_tokens": u.output_tokens,
                        "duration_ms": u.duration_ms,
                        "created_at": u.created_at,
                    }
                    for u in usage
                ],
            }

    def delete(self, conversation_id: str) -> None:
        with Session(self.engine) as session, session.begin():
            result = session.execute(delete(Conversation).where(Conversation.id == conversation_id))
            if result.rowcount != 1:
                raise NotFoundError("Conversation not found.")
