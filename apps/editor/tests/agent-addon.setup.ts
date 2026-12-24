import { spawn } from 'node:child_process';
import { mkdir, mkdtemp, readFile } from 'node:fs/promises';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const editor = path.resolve(fileURLToPath(new URL('../../../', import.meta.url)));
export const workspace = path.dirname(editor);
const scratch = path.join(workspace, 'scratch', 'wp12');
const helper = path.join(editor, 'tooling', 'testing', 'agent-addon-relay.py');
const launcherLib = new URL('../../../tooling/local-demo/lib.mjs', import.meta.url).href;
// Load the plain JS launcher at runtime without adding it to the app's strict JS typecheck.
const { allowAnyDrive, defaultLocalDemoPaths, resolvePythonInterpreter } = await import(launcherLib) as {
	allowAnyDrive(): boolean;
	defaultLocalDemoPaths(options: { editorRoot: string; allowAnyDrive: boolean }): { python: string };
	resolvePythonInterpreter(options: { envPython?: string; defaultPython: string }): string;
};

export function startHelper(args: string[]) {
	const defaults = defaultLocalDemoPaths({ editorRoot: editor, allowAnyDrive: allowAnyDrive() });
	const python = resolvePythonInterpreter({
		envPython: process.env.SIBAMBO_PYTHON,
		defaultPython: defaults.python
	}) || (process.platform === 'win32' ? '' : 'python3');
	if (!python) throw new Error('Builder Python not found. Set SIBAMBO_PYTHON or install the builder-v2 venv for the active storage policy.');
	const child = spawn(python, ['-B', helper, ...args], { cwd: editor, windowsHide: true });
	let stdout = '';
	let stderr = '';
	child.stdout.setEncoding('utf8');
	child.stderr.setEncoding('utf8');
	child.stdout.on('data', (chunk) => { stdout += chunk; });
	child.stderr.on('data', (chunk) => { stderr += chunk; });
	child.stdin.on('error', () => { /* An early child exit is reported through exited. */ });
	const exited = new Promise<{ code: number | null; signal: NodeJS.Signals | null }>((resolve, reject) => {
		child.once('error', reject);
		child.once('close', (code, signal) => resolve({ code, signal }));
	});
	return { child, exited, stdout: () => stdout, stderr: () => stderr };
}

export async function stopDemo(demo: ReturnType<typeof startHelper>, work: string) {
	demo.child.stdin.end();
	const status = await demo.exited;
	const receiptPath = path.join(work, 'cleanup.json');
	let receiptText: string;
	try {
		receiptText = await readFile(receiptPath, 'utf8');
	} catch (error) {
		if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
		throw new Error(`Local demo exited ${JSON.stringify(status)} without a cleanup receipt.\n${demo.stderr()}`);
	}
	const receipt = JSON.parse(receiptText);
	if (status.code !== 0 || receipt.orphans !== 0 || receipt.remaining !== 0 || receipt.discovery !== 0 || receipt.forced !== false) {
		throw new Error(`Local demo cleanup failed: ${receiptText}\n${demo.stderr()}`);
	}
	console.log(`Local demo cleanup: ${receiptText}`);
}

export default async function setup() {
	await mkdir(scratch, { recursive: true });
	const work = await mkdtemp(path.join(scratch, 'local-demo-'));
	const demo = startHelper(['serve', editor, work]);
	let timer: ReturnType<typeof setTimeout> | undefined;
	try {
		await Promise.race([
			new Promise<void>((resolve) => {
				demo.child.stdout.on('data', () => {
					if (demo.stdout().includes('WP12_READY')) resolve();
				});
			}),
			demo.exited.then((status) => {
				throw new Error(`Local demo exited before readiness: ${JSON.stringify(status)}\n${demo.stderr()}`);
			}),
			new Promise<never>((_, reject) => {
				// The repo's production web-server startup budget, separate from browser test timeouts.
				timer = setTimeout(() => reject(new Error('Local demo did not become ready.')), 120_000);
			})
		]);
	} catch (startupError) {
		try {
			await stopDemo(demo, work);
		} catch (cleanupError) {
			throw new AggregateError([startupError, cleanupError], `${startupError}\n${cleanupError}\nLocal demo evidence: ${work}`);
		}
		throw startupError;
	} finally {
		clearTimeout(timer);
	}
	process.env.WP12_E2E_WORK = work;
	return async () => {
		delete process.env.WP12_E2E_WORK;
		await stopDemo(demo, work);
	};
}
