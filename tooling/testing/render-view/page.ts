import { RenderViewTool } from '../../../apps/editor/src/lib/agent/render-view';
const tool = new RenderViewTool();
(globalThis as any).renderView = (args: Record<string, unknown>, snapshot: any) => {
	const started = performance.now();
	try { return { ...tool.render(args, snapshot), ms: Math.round(performance.now() - started) }; }
	catch (error) { return { error: (error as any).body ?? String(error) }; }
};
