"""Retain microseconds when upgrading existing MySQL schemas."""
from alembic import op
from sqlalchemy import inspect
from sqlalchemy.dialects import mysql

revision = '20261230_0002'
down_revision = '20261230_0001'
branch_labels = None
depends_on = None


def upgrade():
    connection = op.get_bind()
    if connection.dialect.name != 'mysql':
        return
    inspector = inspect(connection)
    for table in inspector.get_table_names():
        for column in inspector.get_columns(table):
            if isinstance(column['type'], mysql.DATETIME) and column['type'].fsp != 6:
                op.alter_column(table, column['name'], existing_type=column['type'],
                                type_=mysql.DATETIME(fsp=6), existing_nullable=column['nullable'])


def downgrade():
    raise RuntimeError('Use a forward migration to preserve timestamp precision.')
