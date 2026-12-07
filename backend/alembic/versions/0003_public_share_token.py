"""link publico dinamico revogavel

Revision ID: 0003
Revises: 0002
Create Date: 2026-12-07 16:45:00.000000
"""
from alembic import op
import sqlalchemy as sa


revision = '0003'
down_revision = '0002'
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table('persons', schema=None) as batch_op:
        batch_op.add_column(sa.Column('public_enabled', sa.Boolean(), nullable=False, server_default=sa.false()))
        batch_op.add_column(sa.Column('public_token', sa.String(length=64), nullable=True))
        batch_op.create_index(batch_op.f('ix_persons_public_token'), ['public_token'], unique=True)


def downgrade() -> None:
    with op.batch_alter_table('persons', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_persons_public_token'))
        batch_op.drop_column('public_token')
        batch_op.drop_column('public_enabled')
