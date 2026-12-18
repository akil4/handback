# Opmaint CMMS — Permit to Work (PTW) Module

A Permit to Work module for industrial plant maintenance operations, built with Next.js (App Router), TypeScript, Prisma, and PostgreSQL.

## Stack

- **Frontend / Full-stack:** Next.js (App Router), React, TypeScript, Tailwind CSS
- **Database & ORM:** PostgreSQL, Prisma

## Local Setup (WIP)

1. Copy `.env.example` to `.env` and configure `DATABASE_URL` and `JWT_SECRET`.
2. Start local Postgres (`docker compose up -d`) or point `DATABASE_URL` to a hosted Postgres instance.
3. Run `npm install` and `npm run dev`.
