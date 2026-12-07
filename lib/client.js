window.__ModuleLoader__.load({
	id: "dsh-local-prompt-menu",
	factory: (require) => {
		var module = { exports: {} };
		var exports = module.exports;
		Object.defineProperty(exports, Symbol.toStringTag, { value: "Module" });
		//#region \0rolldown/runtime.js
		var __create = Object.create;
		var __defProp = Object.defineProperty;
		var __getOwnPropDesc = Object.getOwnPropertyDescriptor;
		var __getOwnPropNames = Object.getOwnPropertyNames;
		var __getProtoOf = Object.getPrototypeOf;
		var __hasOwnProp = Object.prototype.hasOwnProperty;
		var __copyProps = (to, from, except, desc) => {
			if (from && typeof from === "object" || typeof from === "function") for (var keys = __getOwnPropNames(from), i = 0, n = keys.length, key; i < n; i++) {
				key = keys[i];
				if (!__hasOwnProp.call(to, key) && key !== except) __defProp(to, key, {
					get: ((k) => from[k]).bind(null, key),
					enumerable: !(desc = __getOwnPropDesc(from, key)) || desc.enumerable
				});
			}
			return to;
		};
		var __toESM = (mod, isNodeMode, target) => (target = mod != null ? __create(__getProtoOf(mod)) : {}, __copyProps(isNodeMode || !mod || !mod.__esModule ? __defProp(target, "default", {
			value: mod,
			enumerable: true
		}) : target, mod));
		//#endregion
		let react = require("react");
		react = __toESM(react, 1);
		let react_dom = require("react-dom");
		let _deepseek_ai_dsh_client_ui_primitives = require("@deepseek-ai/dsh-client-ui-primitives");
		//#region src/contract.mjs
		/**
		* The one path both halves of the bundle agree on.
		*
		* The Host registers the route here and the browser half fetches it; keeping the
		* string in one module means a rename cannot leave the two halves disagreeing.
		* @module dsh-local-prompt-menu/contract
		*/
		/** Path of the plugin's prompt route: `GET` reads the list, `POST` replaces it. */
		const PROMPTS_ROUTE = "/plugins/prompt-menu/prompts";
		//#endregion
		//#region src/client-state.mjs
		/**
		* Everything the browser half can decide without a renderer: the decode step for
		* the Host's payload, and the fetch-backed store both the menu and the settings
		* section subscribe to.
		*
		* Kept free of React so the wire form and the store are assertable without a
		* browser.
		* @module dsh-local-prompt-menu/src/client-state
		*/
		/**
		* One error's message.
		* @param error - the thrown value.
		* @returns the message text.
		*/
		function messageOf(error) {
			return error instanceof Error ? error.message : String(error);
		}
		/**
		* Decode one prompt-list response.
		* @param payload - the parsed JSON, of unknown shape.
		* @returns the rows, the file path, and where the list came from.
		*/
		function decodePrompts(payload) {
			const source = payload !== null && typeof payload === "object" ? payload : {};
			return {
				rows: Array.isArray(source.prompts) ? source.prompts.flatMap((row) => {
					if (row === null || typeof row !== "object" || typeof row.text !== "string") return [];
					return [{
						title: typeof row.title === "string" ? row.title : "",
						text: row.text
					}];
				}) : [],
				file: typeof source.file === "string" ? source.file : "",
				source: source.source === "config" ? "config" : "file"
			};
		}
		/**
		* Create the store the menu and the settings section share.
		*
		* The list has one source of truth on the Host, so this store is a cache with a
		* refresh: the menu refreshes when it opens, and a save replaces the cached list
		* with what the Host acknowledged.
		* @returns subscribe/getSnapshot for React, plus `refresh` and `save`.
		*/
		function createPromptState() {
			const listeners = /* @__PURE__ */ new Set();
			let snapshot = {
				status: "loading",
				rows: [],
				file: "",
				source: "file",
				error: null,
				saving: false
			};
			const notify = () => {
				for (const listener of listeners) listener();
			};
			const update = (patch) => {
				snapshot = {
					...snapshot,
					...patch
				};
				notify();
			};
			async function refresh() {
				try {
					const response = await fetch(PROMPTS_ROUTE, { headers: { accept: "application/json" } });
					if (!response.ok) throw new Error(`HTTP ${String(response.status)}`);
					const decoded = decodePrompts(await response.json());
					update({
						status: "ready",
						rows: decoded.rows,
						file: decoded.file,
						source: decoded.source,
						error: null
					});
				} catch (error) {
					update({
						status: snapshot.rows.length > 0 ? "ready" : "error",
						error: messageOf(error)
					});
				}
			}
			async function save(rows) {
				update({ saving: true });
				try {
					const response = await fetch(PROMPTS_ROUTE, {
						method: "POST",
						headers: {
							"content-type": "application/json",
							accept: "application/json"
						},
						body: JSON.stringify({ prompts: rows })
					});
					const payload = await response.json().catch(() => null);
					if (!response.ok) throw new Error(payload !== null && typeof payload === "object" && typeof payload.error === "string" ? payload.error : `HTTP ${String(response.status)}`);
					const decoded = decodePrompts(payload);
					update({
						status: "ready",
						rows: decoded.rows,
						file: decoded.file,
						source: decoded.source,
						saving: false,
						error: null
					});
					return true;
				} catch (error) {
					update({
						saving: false,
						error: messageOf(error)
					});
					return false;
				}
			}
			return {
				/**
				* Subscribe one component to the store.
				* @param listener - called after every snapshot change.
				* @returns the disposer removing the listener.
				*/
				subscribe(listener) {
					listeners.add(listener);
					return () => {
						listeners.delete(listener);
					};
				},
				/**
				* The current snapshot. Stable between changes, as `useSyncExternalStore` requires.
				* @returns the snapshot.
				*/
				getSnapshot: () => snapshot,
				refresh,
				save
			};
		}
		//#endregion
		//#region src/client.js
		/**
		* Browser half of the local prompt-menu bundle: the composer tool-row button,
		* the searchable prompt popover, and the settings section that edits the list.
		*
		* The list lives in the Host's prompt file, so this half fetches it through the
		* plugin route and posts the whole table back on save; nothing here reads or
		* writes the profile patch. Picking a prompt inserts its text through the
		* session-scope `inputActions` face at the caret captured when the button was
		* pressed — a span carrying the draft revision, so an edit made while the popover
		* was open cannot be overwritten blindly.
		* @module dsh-local-prompt-menu/client
		*/
		/** Bundle id, as the loader handoff and the profile patch row name it. */
		const ID = "dsh-local-prompt-menu";
		/** Locale namespace reserved for this bundle's copy. */
		const NS = "prompt-menu";
		/** Popover width in CSS pixels, clamped to the viewport at open time. */
		const POPOVER_WIDTH = 340;
		/** Gap kept between the popover and the viewport edge. */
		const VIEWPORT_MARGIN = 8;
		/** Chinese copy. The deployment is Chinese-only, so the dictionary is used directly. */
		const ZH = {
			trigger: "提示词",
			search: "搜索提示词",
			emptyList: "还没有提示词。到 设置 → 提示词菜单 里添加，或直接编辑 prompts.yml。",
			noMatch: "没有匹配的提示词",
			settingsNav: "提示词菜单",
			intro: "这里的提示词会出现在输入框左侧的按钮里；点选后插入到按下按钮前的光标位置。",
			storage: "存储文件",
			legacy: "当前列表来自旧配置，保存后会写入 prompts.yml，从此以文件为准。",
			add: "新增一条",
			remove: "删除",
			save: "保存",
			saving: "保存中…",
			saved: "已保存",
			failed: "保存失败，草稿已保留",
			loading: "正在读取提示词…",
			loadFailed: "读取提示词失败",
			retry: "重试",
			title: "标题",
			text: "内容",
			titlePlaceholder: "标题（菜单里显示的名字）",
			textPlaceholder: "要插入的内容",
			emptyText: "内容为空的行不会保存"
		};
		/** Stable empty list so an unready store never looks changed to React. */
		const EMPTY_PROMPTS = Object.freeze([]);
		/**
		* Subscribe one component to the shared prompt store.
		* @param state - the store `createPromptState` returned.
		* @returns the current snapshot.
		*/
		function usePromptSnapshot(state) {
			return react.useSyncExternalStore(react.useCallback((listener) => state.subscribe(listener), [state]), react.useCallback(() => state.getSnapshot(), [state]));
		}
		/** The trigger glyph: three text lines, drawn at the tool row's 14px icon size. */
		function triggerIcon() {
			return react.createElement("svg", {
				viewBox: "0 0 16 16",
				width: 14,
				height: 14,
				"aria-hidden": "true",
				focusable: "false"
			}, react.createElement("path", {
				d: "M3 4.5h10M3 8h10M3 11.5h6",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1.4,
				strokeLinecap: "round"
			}));
		}
		/**
		* The row label: the title, or the text's first line when the title is blank.
		* @param prompt - one prompt row.
		* @returns the visible menu label.
		*/
		function promptLabel(prompt) {
			const title = (prompt.title ?? "").trim();
			if (title !== "") return title;
			return String(prompt.text ?? "").split("\n")[0].slice(0, 48);
		}
		/**
		* Build the composer trigger and its popover.
		* @param ctx - the client root context, with `sessions` and `conversation` optional.
		* @param state - the shared prompt store.
		* @returns the slot component for `conversation.input.left`.
		*/
		function createTrigger(ctx, state) {
			return function PromptMenuTrigger(props) {
				const inputActions = props.inputActions;
				const sessionId = props.sessionId;
				const snapshot = usePromptSnapshot(state);
				const prompts = snapshot.status === "error" ? EMPTY_PROMPTS : snapshot.rows;
				const [open, setOpen] = react.useState(false);
				const [query, setQuery] = react.useState("");
				const [anchor, setAnchor] = react.useState(null);
				const spanRef = react.useRef(null);
				const buttonRef = react.useRef(null);
				const surfaceRef = react.useRef(null);
				const inputRef = react.useRef(null);
				const close = react.useCallback(() => {
					setOpen(false);
					setQuery("");
				}, []);
				/** Hand the keyboard back to the composer after an insertion. */
				const focusComposer = react.useCallback(() => {
					if (sessionId === void 0) return;
					try {
						const sessions = ctx.get("sessions");
						const conversation = ctx.get("conversation");
						const actx = sessions?.scope(sessionId);
						if (actx !== void 0 && actx !== null) conversation?.input.for(actx).focus();
					} catch (_error) {}
				}, [sessionId]);
				/** Insert one prompt at the captured caret, falling back to the live selection. */
				const insert = react.useCallback((prompt) => {
					if (inputActions === void 0) return;
					const text = String(prompt.text ?? "");
					let applied = false;
					if (spanRef.current !== null) applied = inputActions.insertText(text, spanRef.current);
					if (!applied) applied = inputActions.insertText(text, inputActions.captureInsertion());
					close();
					if (applied) focusComposer();
				}, [
					close,
					focusComposer,
					inputActions
				]);
				/** Remember the caret, anchor the popover to the button, refresh the list, and open. */
				const openMenu = react.useCallback(() => {
					if (inputActions === void 0) return;
					const button = buttonRef.current;
					if (button === null) return;
					spanRef.current = inputActions.captureInsertion();
					const box = button.getBoundingClientRect();
					setAnchor({
						left: box.left,
						top: box.top
					});
					setQuery("");
					setOpen(true);
					state.refresh();
				}, [inputActions, state]);
				/** Re-measure the button so the popover follows it while the page moves. */
				const reposition = react.useCallback(() => {
					const button = buttonRef.current;
					if (button === null) return;
					const box = button.getBoundingClientRect();
					setAnchor((current) => current !== null && current.left === box.left && current.top === box.top ? current : {
						left: box.left,
						top: box.top
					});
				}, []);
				react.useEffect(() => {
					if (!open) return void 0;
					const onPointerDown = (event) => {
						const surface = surfaceRef.current;
						const button = buttonRef.current;
						const target = event.target;
						if (surface !== null && surface.contains(target)) return;
						if (button !== null && button.contains(target)) return;
						close();
					};
					const onKeyDown = (event) => {
						if (event.key !== "Escape") return;
						event.stopPropagation();
						close();
					};
					const onResize = () => {
						close();
					};
					document.addEventListener("pointerdown", onPointerDown, true);
					document.addEventListener("keydown", onKeyDown, true);
					window.addEventListener("resize", onResize);
					window.addEventListener("scroll", reposition, true);
					return () => {
						document.removeEventListener("pointerdown", onPointerDown, true);
						document.removeEventListener("keydown", onKeyDown, true);
						window.removeEventListener("resize", onResize);
						window.removeEventListener("scroll", reposition, true);
					};
				}, [
					open,
					close,
					reposition
				]);
				react.useEffect(() => {
					if (open) inputRef.current?.focus();
				}, [open]);
				/** The row buttons currently rendered, in visual order. */
				const rowButtons = () => {
					const surface = surfaceRef.current;
					if (surface === null) return [];
					return Array.from(surface.querySelectorAll("button[role=\"menuitem\"]"));
				};
				/** Enter settles the focused row (or the first match); arrows walk the rows. */
				const onSearchKeyDown = (event) => {
					if (event.key === "Enter") {
						event.preventDefault();
						const rows = rowButtons();
						const focused = document.activeElement;
						(focused !== null && rows.includes(focused) ? focused : rows[0])?.click();
						return;
					}
					if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
					event.preventDefault();
					const rows = rowButtons();
					if (rows.length === 0) return;
					const at = rows.indexOf(document.activeElement);
					rows[event.key === "ArrowDown" ? at < 0 ? 0 : Math.min(at + 1, rows.length - 1) : at < 0 ? rows.length - 1 : Math.max(at - 1, 0)]?.focus();
				};
				if (inputActions === void 0) return null;
				const needle = query.trim().toLowerCase();
				const items = needle === "" ? prompts : prompts.filter((prompt) => `${prompt.title ?? ""}\n${prompt.text ?? ""}`.toLowerCase().includes(needle));
				const popoverStyle = anchor === null ? void 0 : (() => {
					const width = Math.min(POPOVER_WIDTH, window.innerWidth - VIEWPORT_MARGIN * 2);
					const left = Math.max(VIEWPORT_MARGIN, Math.min(anchor.left, window.innerWidth - width - VIEWPORT_MARGIN));
					const bottom = window.innerHeight - anchor.top + VIEWPORT_MARGIN;
					return {
						position: "fixed",
						left: `${left}px`,
						bottom: `${bottom}px`,
						width: `${width}px`,
						display: "flex",
						flexDirection: "column",
						maxHeight: "min(420px, 60vh)",
						overflow: "hidden"
					};
				})();
				const popover = open && popoverStyle !== void 0 ? (0, react_dom.createPortal)(react.createElement(_deepseek_ai_dsh_client_ui_primitives.MenuSurface, {
					ref: surfaceRef,
					className: "dsh-pm-pop",
					style: popoverStyle,
					role: "dialog",
					"aria-label": ZH.trigger
				}, react.createElement("div", { className: "dsh-pm-search" }, react.createElement(_deepseek_ai_dsh_client_ui_primitives.Input, {
					ref: inputRef,
					value: query,
					placeholder: ZH.search,
					"aria-label": ZH.search,
					onChange: (event) => {
						setQuery(event.target.value);
					},
					onKeyDown: onSearchKeyDown
				})), react.createElement("div", {
					className: "dsh-pm-list",
					role: "menu"
				}, items.length === 0 ? react.createElement("p", { className: "dsh-pm-empty" }, prompts.length === 0 ? ZH.emptyList : ZH.noMatch) : items.map((prompt, index) => react.createElement(_deepseek_ai_dsh_client_ui_primitives.MenuItemButton, {
					key: `${index}-${prompt.title ?? ""}`,
					onSelect: () => {
						insert(prompt);
					}
				}, react.createElement("span", { className: "dsh-pm-title" }, promptLabel(prompt)))))), document.body) : null;
				return react.createElement(react.Fragment, null, react.createElement("button", {
					ref: buttonRef,
					type: "button",
					className: "dsh-pm-trigger",
					"aria-label": ZH.trigger,
					"aria-haspopup": "dialog",
					"aria-expanded": open,
					title: ZH.trigger,
					onMouseDown: (event) => {
						event.preventDefault();
					},
					onClick: openMenu
				}, triggerIcon()), popover);
			};
		}
		/**
		* Normalize one stored row into the editor's draft row.
		* @param row - one prompt row.
		* @returns the draft row.
		*/
		function draftOf(row) {
			return {
				title: row.title ?? "",
				text: row.text ?? ""
			};
		}
		/**
		* Build the settings section editing the prompt list.
		* @param state - the shared prompt store.
		* @returns the slot component for `settings.section`.
		*/
		function createSettings(state) {
			return function PromptMenuSettingsPage() {
				const snapshot = usePromptSnapshot(state);
				const [rows, setRows] = react.useState([]);
				const [dirty, setDirty] = react.useState(false);
				const [status, setStatus] = react.useState("idle");
				react.useEffect(() => {
					if (snapshot.status !== "ready" || dirty) return;
					setRows(snapshot.rows.map(draftOf));
				}, [snapshot, dirty]);
				const touch = () => {
					setDirty(true);
					setStatus("idle");
				};
				const edit = (index, field, value) => {
					touch();
					setRows((current) => current.map((row, at) => at === index ? {
						...row,
						[field]: value
					} : row));
				};
				const add = () => {
					touch();
					setRows((current) => [...current, {
						title: "",
						text: ""
					}]);
				};
				const remove = (index) => {
					touch();
					setRows((current) => current.filter((_row, at) => at !== index));
				};
				const save = async () => {
					const value = rows.map((row) => ({
						title: row.title.trim(),
						text: row.text
					})).filter((row) => row.text.trim() !== "");
					setStatus("saving");
					const accepted = await state.save(value);
					setStatus(accepted ? "saved" : "failed");
					if (accepted) setDirty(false);
				};
				const loading = snapshot.status === "loading";
				const disabled = snapshot.status !== "ready";
				const emptyText = rows.some((row) => row.text.trim() === "");
				const saving = status === "saving";
				return react.createElement("section", { className: "dsh-pm-settings" }, react.createElement("p", { className: "dsh-pm-hint" }, loading ? ZH.loading : ZH.intro), snapshot.file !== "" ? react.createElement("p", { className: "dsh-pm-hint" }, `${ZH.storage}：${snapshot.file}`) : null, snapshot.error !== null ? react.createElement("p", { className: "dsh-pm-warn" }, `${ZH.loadFailed}：${snapshot.error}`, react.createElement(_deepseek_ai_dsh_client_ui_primitives.Button, {
					variant: "ghost",
					size: "sm",
					onClick: () => {
						state.refresh();
					}
				}, ZH.retry)) : null, snapshot.source === "config" && snapshot.status === "ready" ? react.createElement("p", { className: "dsh-pm-note" }, ZH.legacy) : null, rows.map((row, index) => react.createElement("div", {
					key: index,
					className: "dsh-pm-edit"
				}, react.createElement("input", {
					className: "dsh-pm-title-input",
					value: row.title,
					placeholder: ZH.titlePlaceholder,
					"aria-label": ZH.title,
					disabled,
					onChange: (event) => {
						edit(index, "title", event.target.value);
					}
				}), react.createElement("textarea", {
					className: "dsh-pm-text-input",
					value: row.text,
					placeholder: ZH.textPlaceholder,
					"aria-label": ZH.text,
					rows: 4,
					disabled,
					onChange: (event) => {
						edit(index, "text", event.target.value);
					}
				}), react.createElement("div", { className: "dsh-pm-row-actions" }, react.createElement(_deepseek_ai_dsh_client_ui_primitives.Button, {
					variant: "ghost",
					size: "sm",
					disabled,
					onClick: () => {
						remove(index);
					}
				}, ZH.remove)))), react.createElement("div", { className: "dsh-pm-actions" }, react.createElement(_deepseek_ai_dsh_client_ui_primitives.Button, {
					variant: "outline",
					disabled,
					onClick: add
				}, ZH.add), react.createElement(_deepseek_ai_dsh_client_ui_primitives.Button, {
					variant: "primary",
					disabled: disabled || !dirty || saving || emptyText,
					onClick: () => {
						save();
					}
				}, saving ? ZH.saving : ZH.save)), emptyText ? react.createElement("p", { className: "dsh-pm-warn" }, ZH.emptyText) : null, status === "saved" ? react.createElement("p", { className: "dsh-pm-note" }, ZH.saved) : null, status === "failed" ? react.createElement("p", { className: "dsh-pm-warn" }, ZH.failed) : null);
			};
		}
		/** Style tag id, so activation never injects a second copy. */
		const STYLE_ID = `${ID}/client-styles.css`;
		/** The plugin's stylesheet: the round trigger, the popover shell, and the editor rows. */
		const CSS = `
.dsh-pm-trigger{display:grid;place-items:center;flex:none;width:28px;height:28px;padding:0;border:none;border-radius:999px;background:var(--dsw-specific-selector);color:var(--dsw-alias-label-primary);cursor:pointer}
.dsh-pm-trigger:hover,.dsh-pm-trigger[aria-expanded="true"]{opacity:.86}
.dsh-pm-trigger:focus-visible{outline:2px solid currentColor;outline-offset:2px}
.dsh-pm-pop{z-index:70}
.dsh-pm-search{padding:8px 8px 4px}
.dsh-pm-list{min-height:0;overflow-y:auto;padding:4px}
.dsh-pm-empty{margin:0;padding:16px 12px;text-align:center;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}
.dsh-pm-title{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}
.dsh-pm-settings{display:flex;flex-direction:column;gap:12px;max-width:760px}
.dsh-pm-hint{margin:0;font-size:13px;line-height:1.6;color:var(--dsw-alias-label-secondary);word-break:break-all}
.dsh-pm-edit{display:flex;flex-direction:column;gap:8px;padding:12px;border:1px solid var(--dsw-alias-line-secondary,rgba(127,127,127,.28));border-radius:12px}
.dsh-pm-title-input,.dsh-pm-text-input{width:100%;box-sizing:border-box;font:inherit;font-size:13px;color:var(--dsw-alias-label-primary);background:transparent;border:1px solid var(--dsw-alias-line-secondary,rgba(127,127,127,.28));border-radius:8px;padding:6px 8px}
.dsh-pm-text-input{resize:vertical;min-height:72px;line-height:1.55}
.dsh-pm-title-input:focus-visible,.dsh-pm-text-input:focus-visible{outline:2px solid currentColor;outline-offset:1px}
.dsh-pm-row-actions{display:flex;justify-content:flex-end}
.dsh-pm-actions{display:flex;gap:8px}
.dsh-pm-warn{margin:0;font-size:13px;color:var(--dsw-alias-label-error,inherit)}
.dsh-pm-note{margin:0;font-size:13px;color:var(--dsw-alias-label-secondary)}
`;
		/**
		* Inject the stylesheet once per page.
		* @returns the disposer removing the tag.
		*/
		function installStyles() {
			if (typeof document === "undefined") return () => {};
			if (document.querySelector(`style[data-plugin-css="${STYLE_ID}"]`) !== null) return () => {};
			const tag = document.createElement("style");
			tag.dataset.pluginCss = STYLE_ID;
			tag.textContent = CSS;
			document.head.appendChild(tag);
			return () => {
				tag.remove();
			};
		}
		/** Services this browser half needs before it applies. */
		const inject = ["slots", "locale"];
		/**
		* Register the composer button and the settings section.
		* @param ctx - client root context, with `slots` and `locale` live.
		*/
		function apply(ctx) {
			ctx.effect(() => ctx.locale.register(NS, { zh: ZH }), `${ID}: dictionary`);
			ctx.effect(() => installStyles(), `${ID}: styles`);
			const state = createPromptState();
			state.refresh();
			ctx.slots.inject("conversation.input.left", () => ctx.slots.register({
				name: "conversation.input.left",
				id: "prompt-menu",
				order: 30,
				inject: (sessionId) => ({ sessionId })
			}, createTrigger(ctx, state)));
			ctx.slots.inject("settings.section", () => ctx.slots.register({
				name: "settings.section",
				id: "prompt-menu",
				order: 26,
				label: () => ZH.settingsNav
			}, createSettings(state)));
		}
		//#endregion
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});

//# sourceMappingURL=client.js.map