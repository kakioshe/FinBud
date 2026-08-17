# App Workspace

This folder is intended to be the Git root for the application code.

## Structure

- `client/`: React and Vite frontend
- `server/`: Express API
- `shared/`: shared types, schemas, and constants
- `db/`: Prisma schema, migrations, and seed logic

## Notes

- Initialize Git in this folder when ready.
- Use `.env.example` as the safe reference for local environment values.
- Keep secrets, local databases, and build output out of Git.
