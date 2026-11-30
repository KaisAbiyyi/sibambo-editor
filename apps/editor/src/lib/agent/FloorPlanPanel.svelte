<script lang="ts">
	/**
	 * SIB-MCP-MODELING-001 v2.3 C17 — 2D Denah (Floor Plan) overlay panel.
	 *
	 * Renders `sibambo-plan-v1` JSON strictly via declarative Svelte `<svg>` markup
	 * (pure Svelte directives, zero geometry kernel imports on the main thread).
	 */
	import {
		formatAreaSqm,
		planArcPathD,
		planDimGeometry,
		planPochePathD,
		planViewBox,
		safeSvgFileName,
		type FloorPlanJson,
		type FloorPlanModuleOption
	} from './plan-types.js';

	const DENAH_DEBOUNCE_MS = 300;
	const MIN_CUT_HEIGHT = 0.1;
	const MAX_CUT_HEIGHT = 3.0;

	let {
		open,
		modules,
		revision,
		requestPlan,
		onClose,
		initialPlan = null
	}: {
		open: boolean;
		modules: readonly FloorPlanModuleOption[];
		revision: number | null;
		requestPlan: (moduleId: string, cutHeight: number) => Promise<FloorPlanJson>;
		onClose: () => void;
		initialPlan?: FloorPlanJson | null;
	} = $props();

	let selectedModuleId = $state('');
	let cutHeight = $state(1.2);
	let fetchedPlan = $state<FloorPlanJson | null>(null);
	let error = $state('');
	let loading = $state(false);
	let svgEl = $state<SVGSVGElement | null>(null);
	let requestToken = 0;
	const activeModuleId = $derived(selectedModuleId || modules[0]?.id || '');
	const plan = $derived(
		fetchedPlan && fetchedPlan.moduleId === activeModuleId
			? fetchedPlan
			: initialPlan && (!activeModuleId || initialPlan.moduleId === activeModuleId)
				? initialPlan
				: null
	);

	$effect(() => {
		if (modules.length === 0) {
			selectedModuleId = '';
			return;
		}
		if (!selectedModuleId || !modules.some((m) => m.id === selectedModuleId)) {
			selectedModuleId = modules[0]!.id;
		}
	});

	$effect(() => {
		if (!open || !activeModuleId || revision === null) return;
		const moduleId = activeModuleId;
		const clampedCut = Math.max(MIN_CUT_HEIGHT, Math.min(MAX_CUT_HEIGHT, Number.isFinite(cutHeight) ? cutHeight : 1.2));
		const token = ++requestToken;

		const timer = setTimeout(() => {
			loading = true;
			error = '';
			void requestPlan(moduleId, clampedCut)
				.then((nextPlan) => {
					if (token !== requestToken) return;
					fetchedPlan = nextPlan;
					error = '';
				})
				.catch((err) => {
					if (token !== requestToken) return;
					// Keep the last good plan visible while showing the failure message.
					error = err instanceof Error ? err.message : 'Gagal memuat denah.';
				})
				.finally(() => {
					if (token === requestToken) loading = false;
				});
		}, DENAH_DEBOUNCE_MS);

		return () => {
			clearTimeout(timer);
		};
	});

	const view = $derived.by(() => (plan ? planViewBox(plan) : null));
	const beyondLines = $derived.by(() => (plan ? plan.lines.filter((l) => l.cls === 'beyond') : []));
	const foregroundLines = $derived.by(() => (plan ? plan.lines.filter((l) => l.cls !== 'beyond') : []));

	function handleCutInput(event: Event): void {
		const raw = Number((event.currentTarget as HTMLInputElement).value);
		if (!Number.isFinite(raw)) return;
		cutHeight = Math.max(MIN_CUT_HEIGHT, Math.min(MAX_CUT_HEIGHT, Math.round(raw * 100) / 100));
	}

	function downloadSvg(): void {
		if (!plan || !svgEl || typeof XMLSerializer === 'undefined') return;
		const xml = `<?xml version="1.0" encoding="UTF-8"?>\n${new XMLSerializer().serializeToString(svgEl)}`;
		const blob = new Blob([xml], { type: 'image/svg+xml;charset=utf-8' });
		const url = URL.createObjectURL(blob);
		const a = document.createElement('a');
		a.href = url;
		a.download = safeSvgFileName(plan.moduleId);
		document.body.append(a);
		a.click();
		a.remove();
		setTimeout(() => URL.revokeObjectURL(url), 1000);
	}
</script>

{#if open}
	<div class="denah-panel" role="dialog" aria-label="Denah 2D" tabindex="-1" onpointerdown={(e) => e.stopPropagation()} onkeydown={(e) => e.stopPropagation()}>
		<header class="denah-head">
			<strong>Denah</strong>
			<div class="denah-controls">
				<label>
					<span class="sr-only">Modul</span>
					<select aria-label="Modul denah" bind:value={selectedModuleId} disabled={modules.length === 0}>
						{#if modules.length === 0}
							<option value="">Tidak ada modul</option>
						{:else}
							{#each modules as mod, i (i)}
								<option value={mod.id}>{mod.name ? `${mod.name} (${mod.id})` : mod.id}</option>
							{/each}
						{/if}
					</select>
				</label>
				<label class="denah-cut-label">
					<span>Potong (m)</span>
					<input
						type="number"
						aria-label="Tinggi potong (m)"
						min="0.10"
						max="3.00"
						step="0.05"
						value={cutHeight.toFixed(2)}
						oninput={handleCutInput}
					/>
				</label>
				<button type="button" onclick={downloadSvg} disabled={!plan}>Unduh SVG</button>
				<button type="button" onclick={onClose} aria-label="Tutup denah">Tutup</button>
			</div>
		</header>

		{#if error}
			<p class="mcp-error denah-status" role="alert">{error}</p>
		{:else if loading}
			<p class="mcp-meta denah-status">Memperbarui denah…</p>
		{/if}

		<div class="denah-canvas">
			{#if plan && view}
				<svg
					bind:this={svgEl}
					class="denah-svg"
					xmlns="http://www.w3.org/2000/svg"
					viewBox={view.viewBox}
					width="100%"
					height="100%"
					role="img"
					aria-label={`Denah ${plan.moduleId}`}
				>
					<title>{plan.moduleId} cut z={plan.cutHeight.toFixed(2)}m</title>
					<rect x={view.minX} y={view.minY} width={view.width} height={view.height} fill="#ffffff" />
					<g transform="scale(1,-1)">
						{#each beyondLines as line}
							<line
								class="beyond"
								x1={line.a[0]}
								y1={line.a[1]}
								x2={line.b[0]}
								y2={line.b[1]}
								stroke="#6b7280"
								stroke-width="0.008"
								data-ref={line.ref}
							/>
						{/each}
						{#each plan.poche as item, i (i)}
							{@const d = planPochePathD(item.rings)}
							{#if d}
								<path
									class="poche"
									d={d}
									fill="#1d1f24"
									fill-rule="evenodd"
									data-element-id={item.elementId}
								/>
							{/if}
						{/each}
						{#each foregroundLines as line}
							<line
								class={line.cls}
								x1={line.a[0]}
								y1={line.a[1]}
								x2={line.b[0]}
								y2={line.b[1]}
								stroke={line.cls === 'opening-above' || line.cls === 'opening-below' ? '#6b7280' : '#1d1f24'}
								stroke-width={line.cls === 'door-leaf' ? 0.012 : line.cls === 'opening-above' || line.cls === 'opening-below' ? 0.008 : 0.01}
								stroke-dasharray={line.cls === 'opening-above' || line.cls === 'opening-below' ? '0.06 0.04' : undefined}
								data-ref={line.ref}
							/>
						{/each}
						{#each plan.arcs as arc, i (i)}
							{@const d = planArcPathD(arc)}
							{#if d}
								<path
									class="door-swing"
									d={d}
									fill="none"
									stroke="#1d1f24"
									stroke-width="0.008"
									data-ref={arc.ref}
								/>
							{/if}
						{/each}
						{#each plan.dims as dim}
							{@const g = planDimGeometry(dim)}
							<line class="dim" x1={g.x1} y1={g.y1} x2={g.x2} y2={g.y2} stroke="#4b5563" stroke-width="0.008" />
						{/each}
					</g>
					{#if plan.spaces.length > 0}
						<g class="spaces">
							{#each plan.spaces as space, i (i)}
								{@const lx = space.label[0]}
								{@const ly = -space.label[1]}
								<text
									class="space-label"
									x={lx}
									y={ly}
									text-anchor="middle"
									font-size="0.22"
									fill="#1d1f24"
									data-element-id={space.elementId}
								>
									<tspan x={lx} dy="-0.08">{space.name}</tspan>
									<tspan x={lx} dy="0.26">{space.enclosed ? formatAreaSqm(space.area) : 'unenclosed'}</tspan>
								</text>
							{/each}
						</g>
					{/if}
					{#if plan.dims.length > 0}
						<g class="dims">
							{#each plan.dims as dim}
								{@const g = planDimGeometry(dim)}
								{@const sy = -g.ty}
								<text
									class="dim-label"
									x={g.tx}
									y={sy}
									text-anchor="middle"
									font-size="0.22"
									fill="#4b5563"
									transform={g.vertical ? `rotate(-90 ${g.tx} ${sy})` : undefined}
								>{dim.text}</text>
							{/each}
						</g>
					{/if}
				</svg>
			{:else if modules.length === 0}
				<p class="mcp-meta denah-empty">Belum ada modul arsitektur yang siap ditampilkan.</p>
			{:else}
				<p class="mcp-meta denah-empty">Memuat denah modul…</p>
			{/if}
		</div>
	</div>
{/if}
