"""cadastro de usuarios com aprovacao e email

Revision ID: 0004
Revises: 0003
Create Date: 2026-12-08 11:22:00.000000
"""
from alembic import op
import sqlalchemy as sa


revision = '0004'
down_revision = '0003'
branch_labels = None
depends_on = None


def upgrade() -> None:
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.add_column(sa.Column('full_name', sa.String(length=120), nullable=True))
        batch_op.add_column(sa.Column('email', sa.String(length=160), nullable=True))
        batch_op.add_column(
            sa.Column('approval_status', sa.String(length=16), nullable=False, server_default='approved')
        )
        batch_op.create_index(batch_op.f('ix_users_email'), ['email'], unique=True)


def downgrade() -> None:
    with op.batch_alter_table('users', schema=None) as batch_op:
        batch_op.drop_index(batch_op.f('ix_users_email'))
        batch_op.drop_column('approval_status')
        batch_op.drop_column('email')
        batch_op.drop_column('full_name')
