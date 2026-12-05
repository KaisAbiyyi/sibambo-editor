import { defineConfig, devices } from '@playwright/test';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const scratch = fileURLToPath(new URL('../../../scratch/wp12/', import.meta.url));

export default defineConfig<{}, { localDemo: boolean }>({
	testDir: './tests',
	testMatch: 'agent-addon.spec.ts',
	globalSetup: './tests/agent-addon.setup.ts',
	workers: 1,
	fullyParallel: false,
	outputDir: path.join(scratch, 'playwright-artifacts'),
	reporter: [['list'], ['json', { outputFile: path.join(scratch, 'playwright-results.json') }]],
	projects: [{ name: 'agent-addon-chromium', use: { ...devices['Desktop Chrome'] } }],
	use: { baseURL: 'http://localhost:5175', channel: 'chromium', headless: true, localDemo: true }
});
