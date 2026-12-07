import { defineConfig } from 'vitest/config'

// P1I_VITEST_MAX_WORKERS: a count ("4") or a share of the cores ("50%").
// Unset (the normal case): Vitest's default, all cores but one.
function maxWorkersFromEnv(): number | string | undefined {
  const value = process.env.P1I_VITEST_MAX_WORKERS
  if (!value) return undefined
  return /^\d+$/.test(value) ? Number(value) : value
}

export default defineConfig({
  esbuild: { target: 'es2022' },
  test: {
    environment: 'node',
    exclude: ['dist/**', 'node_modules/**'],
    maxWorkers: maxWorkersFromEnv(),
  },
})
