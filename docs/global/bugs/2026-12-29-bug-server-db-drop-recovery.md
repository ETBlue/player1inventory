# Bug: the server may stay stuck after the database drops its connection

Status: investigating (stub).

## Symptom

On 2026-12-28, in the full Neon E2E run on `develop` 55a48b77d, Neon closed the
database connection at about 09:50 UTC (`Server has closed the connection.`).
From then until about 11:40 UTC almost every request failed. The server
recovered without a restart.

## Root cause

To be filled in after the reproduction.

## Fix

To be filled in.
