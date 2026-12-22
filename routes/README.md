# Built-in routes

GPX files or route files (`*.json`) in this folder are processed at build time with the same code as the in-app import and shipped with the page (FR-11.12). Only add files you own or may redistribute.

A file's name gives the route its id. If you rename a file, add the old id to `RENAMED_ROUTES` in `src/routeLibrary.ts`, so favorites, recent routes, and coach links keep working.
