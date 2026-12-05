"""WP12 scripted relay and production local-demo process supervision."""
import asyncio
import ctypes
import json
import os
import shutil
import signal
import subprocess
import sys
import threading
from pathlib import Path


def stop_on_windows(pid):
    console = ctypes.WinDLL('kernel32', use_last_error=True)
    console.FreeConsole()
    if not console.AttachConsole(pid):
        raise ctypes.WinError(ctypes.get_last_error())
    try:
        if not console.SetConsoleCtrlHandler(None, True):
            raise ctypes.WinError(ctypes.get_last_error())
        if not console.GenerateConsoleCtrlEvent(0, 0):
            raise ctypes.WinError(ctypes.get_last_error())
    finally:
        console.FreeConsole()


def supervise(editor, work):
    work = Path(work)
    run_root = work / 'run'
    log_path = work / 'launcher.log'
    windows = os.name == 'nt'
    job = None
    if windows:
        import win32api
        import win32con
        import win32job

        job = win32job.CreateJobObject(None, '')
        limits = win32job.QueryInformationJobObject(job, win32job.JobObjectExtendedLimitInformation)
        limits['BasicLimitInformation']['LimitFlags'] |= win32job.JOB_OBJECT_LIMIT_KILL_ON_JOB_CLOSE
        win32job.SetInformationJobObject(job, win32job.JobObjectExtendedLimitInformation, limits)
        startup = subprocess.STARTUPINFO()
        startup.dwFlags |= subprocess.STARTF_USESHOWWINDOW
        startup.wShowWindow = subprocess.SW_HIDE
        options = {'creationflags': subprocess.CREATE_NEW_CONSOLE, 'startupinfo': startup}
    else:
        options = {'start_new_session': True}

    def survivors(pid):
        if windows:
            return win32job.QueryInformationJobObject(job, win32job.JobObjectBasicAccountingInformation)['ActiveProcesses']
        listing = subprocess.check_output(['ps', '-e', '-o', 'pgid='], text=True)
        return listing.split().count(str(pid))

    stop = threading.Event()

    def wait_for_parent():
        sys.stdin.buffer.read(1)
        stop.set()

    with log_path.open('wb') as log:
        launcher = subprocess.Popen(
            [shutil.which('node'), 'tooling/local-demo/launch.mjs', '--python', sys.executable,
             '--run-root', str(run_root), '--playground', str(work / 'playground'),
             '--record-root', str(work / 'sessions'), '--clients', 'other', '--rebuild'],
            cwd=editor, stdout=log, stderr=subprocess.STDOUT, stdin=subprocess.DEVNULL, **options,
        )
        assigned = False
        forced = False
        try:
            if windows:
                handle = win32api.OpenProcess(win32con.PROCESS_SET_QUOTA | win32con.PROCESS_TERMINATE, False, launcher.pid)
                try:
                    win32job.AssignProcessToJobObject(job, handle)
                    assigned = True
                finally:
                    handle.Close()
            threading.Thread(target=wait_for_parent, daemon=True).start()
            while launcher.poll() is None and not stop.is_set():
                if 'LOCAL DEMO READY' in log_path.read_text(encoding='utf-8', errors='replace'):
                    print('WP12_READY', flush=True)
                    stop.wait()
                    break
                stop.wait(0.1)
            if not stop.is_set():
                raise RuntimeError(f'launcher exited before readiness: {launcher.returncode}; see {log_path}')
        finally:
            try:
                if launcher.poll() is None:
                    if windows:
                        stop_on_windows(launcher.pid)
                    else:
                        launcher.send_signal(signal.SIGINT)
                    launcher.wait(timeout=10)
            finally:
                if not assigned and windows and launcher.poll() is None:
                    subprocess.run(['taskkill', '/PID', str(launcher.pid), '/T', '/F'], check=True, stdout=log)
                orphans = survivors(launcher.pid)
                if orphans:
                    forced = True
                    if windows:
                        win32job.TerminateJobObject(job, 1)
                    else:
                        os.killpg(launcher.pid, signal.SIGKILL)
                launcher.wait()
                remaining = survivors(launcher.pid)
                discovery = len(list((run_root / 'private').glob('bridge-*.json')))
                receipt = {'orphans': orphans, 'remaining': remaining, 'discovery': discovery,
                           'launcherExit': launcher.returncode, 'forced': forced}
                (work / 'cleanup.json').write_text(json.dumps(receipt), encoding='utf-8')
                if job is not None:
                    job.Close()
                if orphans or remaining or discovery or launcher.returncode:
                    raise RuntimeError(f'local-demo cleanup or launcher exit failed: {receipt}')


async def stdio_inventory(builder, run_root):
    from mcp import Client, StdioServerParameters

    params = StdioServerParameters(command=sys.executable, args=['-B', '-m', 'service.stdio_bridge'], cwd=builder,
                                   env={**os.environ, 'PYTHONPATH': builder, 'SIBAMBO_LOCAL_RUN_ROOT': run_root,
                                        'SIBAMBO_CLIENT_SLOT': 'other'})
    async with Client(params) as client:
        return sorted(tool.name for tool in (await client.list_tools()).tools)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    mode, *args = sys.argv[1:]
    if mode == 'serve':
        supervise(*args)
    else:
        builder, run_root = args
        sys.path.insert(0, builder)
        if mode == 'stdio':
            result = asyncio.run(stdio_inventory(builder, run_root))
        elif mode == 'call':
            from service.bridge import bridge_call_addon

            request = json.load(sys.stdin)
            result = bridge_call_addon(request['tool'], request['args'], run_root, 'other', request['session'])
        else:
            raise ValueError(f'unknown mode {mode}')
        print(json.dumps(result, ensure_ascii=False))
