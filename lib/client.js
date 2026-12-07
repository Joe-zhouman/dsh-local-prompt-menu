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
		//#region src/pipeline.mjs
		/**
		* Pure display and editing pipeline for the prompt library: category ordering,
		* grouping, search filtering, drag-and-drop reordering, and title sorting.
		*
		* Kept free of DOM and React so both the composer popover and the settings live
		* preview share the exact same grouping/order rules and every operation is
		* unit-testable in plain Node.
		* @module dsh-local-prompt-menu/src/pipeline
		*/
		/** Label shown for prompts without a category when named categories exist. */
		const UNCATEGORIZED_LABEL = "未分类";
		/**
		* Visible menu label for one prompt: trimmed title, or first line of text
		* truncated to 48 characters.
		* @param prompt - one prompt row.
		* @returns the display label.
		*/
		function promptLabel(prompt) {
			const title = String(prompt?.title ?? "").trim();
			if (title !== "") return title;
			return String(prompt?.text ?? "").split("\n")[0].trim().slice(0, 48);
		}
		/**
		* Single-line excerpt of a prompt's body text for compact preview rows.
		* @param prompt - one prompt row.
		* @param maxChars - maximum characters before ellipsis.
		* @returns trimmed single-line snippet.
		*/
		function promptSnippet(prompt, maxChars = 64) {
			const compact = String(prompt?.text ?? "").replace(/\s+/g, " ").trim();
			if (compact.length <= maxChars) return compact;
			return `${compact.slice(0, Math.max(0, maxChars - 1))}…`;
		}
		/**
		* Deduplicate and trim a category list while preserving order.
		* @param categories - candidate category names.
		* @returns clean ordered list of unique non-empty names.
		*/
		function uniqueCategories(categories) {
			if (!Array.isArray(categories)) return [];
			const seen = /* @__PURE__ */ new Set();
			const result = [];
			for (const raw of categories) {
				if (typeof raw !== "string") continue;
				const name = raw.trim();
				if (name === "" || seen.has(name)) continue;
				seen.add(name);
				result.push(name);
			}
			return result;
		}
		/**
		* Compute the effective ordered category list: explicit `categories` first,
		* followed by any non-empty `prompt.category` not yet listed (first-seen order).
		* @param prompts - prompt rows.
		* @param categories - explicit ordered category names.
		* @returns complete ordered list of unique category names.
		*/
		function effectiveCategories(prompts, categories = []) {
			const ordered = uniqueCategories(categories);
			const seen = new Set(ordered);
			if (Array.isArray(prompts)) for (const row of prompts) {
				const name = typeof row?.category === "string" ? row.category.trim() : "";
				if (name === "" || seen.has(name)) continue;
				seen.add(name);
				ordered.push(name);
			}
			return ordered;
		}
		/**
		* Reorder prompts into canonical display order (grouped by effective category
		* order, with uncategorized prompts last) while preserving relative order inside
		* each category.
		* @param prompts - prompt rows.
		* @param categories - explicit category order.
		* @returns `{ categories, prompts }` in canonical menu order.
		*/
		function canonicalizeLibrary(prompts, categories = []) {
			const orderedCategories = effectiveCategories(prompts, categories);
			const buckets = new Map(orderedCategories.map((name) => [name, []]));
			const uncategorized = [];
			for (const row of prompts) {
				const name = typeof row?.category === "string" ? row.category.trim() : "";
				const bucket = name !== "" ? buckets.get(name) : void 0;
				if (bucket !== void 0) bucket.push(row);
				else uncategorized.push(row);
			}
			return {
				categories: orderedCategories,
				prompts: [...orderedCategories.flatMap((name) => buckets.get(name) ?? []), ...uncategorized]
			};
		}
		/**
		* Check whether one prompt matches a lowercase search needle (title, category,
		* or body text).
		* @param prompt - one prompt row.
		* @param needle - trimmed lowercase query.
		* @returns true when matched.
		*/
		function matchesQuery(prompt, needle) {
			if (needle === "") return true;
			return `${prompt.title ?? ""}\n${prompt.category ?? ""}\n${prompt.text ?? ""}`.toLowerCase().includes(needle);
		}
		/**
		* Build the ordered menu sections shared by the composer popover and the
		* settings live preview.
		*
		* When no named categories exist, returns a single unnamed section (`label: ''`)
		* so flat libraries render without a redundant heading. When at least one named
		* category exists, returns named category sections in `categories` order,
		* followed by an uncategorized section when uncategorized prompts exist.
		*
		* @param prompts - prompt rows (each may carry an optional stable `id`).
		* @param categories - explicit ordered category names.
		* @param opts - optional `{ query, categoryFilter, includeEmptyCategories, uncategorizedLabel }`.
		* @returns `{ sections, items, categories, grouped }`.
		*/
		function buildMenuSections(prompts, categories = [], opts = {}) {
			const { query = "", categoryFilter = null, includeEmptyCategories = false, uncategorizedLabel = UNCATEGORIZED_LABEL } = opts;
			const needle = String(query).trim().toLowerCase();
			const orderedCategories = effectiveCategories(prompts, categories);
			const hasNamedCategories = orderedCategories.length > 0;
			const buckets = new Map(orderedCategories.map((name) => [name, []]));
			const uncategorized = [];
			prompts.forEach((prompt, index) => {
				const category = typeof prompt.category === "string" ? prompt.category.trim() : "";
				const item = {
					id: prompt.id ?? `idx-${String(index)}`,
					index,
					prompt,
					category,
					label: promptLabel(prompt),
					snippet: promptSnippet(prompt)
				};
				if (!matchesQuery(prompt, needle)) return;
				if (category !== "" && buckets.has(category)) buckets.get(category).push(item);
				else uncategorized.push(item);
			});
			if (!hasNamedCategories) return {
				sections: uncategorized.length > 0 ? [{
					id: "",
					label: "",
					uncategorized: true,
					items: uncategorized
				}] : [],
				items: uncategorized,
				categories: [],
				grouped: false
			};
			const sections = [];
			for (const name of orderedCategories) {
				if (categoryFilter !== null && categoryFilter !== name) continue;
				const items = buckets.get(name) ?? [];
				if (items.length === 0 && !includeEmptyCategories) continue;
				sections.push({
					id: name,
					label: name,
					uncategorized: false,
					items
				});
			}
			if (categoryFilter === null || categoryFilter === "") {
				if (uncategorized.length > 0) sections.push({
					id: "",
					label: uncategorizedLabel,
					uncategorized: true,
					items: uncategorized
				});
			}
			return {
				sections,
				items: sections.flatMap((section) => section.items),
				categories: orderedCategories,
				grouped: true
			};
		}
		/**
		* Add a new category name to the end of `categories`. Rejects blank or duplicate
		* names without mutating the input.
		* @param library - `{ categories, prompts }`.
		* @param rawName - new category name.
		* @returns `{ library, added, reason? }`.
		*/
		function addCategory(library, rawName) {
			const name = String(rawName ?? "").trim();
			const categories = effectiveCategories(library.prompts, library.categories);
			if (name === "") return {
				library: {
					categories,
					prompts: library.prompts
				},
				added: false,
				reason: "empty"
			};
			if (categories.includes(name)) return {
				library: {
					categories,
					prompts: library.prompts
				},
				added: false,
				reason: "duplicate"
			};
			return {
				library: {
					categories: [...categories, name],
					prompts: library.prompts
				},
				added: true
			};
		}
		/**
		* Rename an existing category and update every prompt assigned to it.
		* @param library - `{ categories, prompts }`.
		* @param oldName - existing category name.
		* @param rawNewName - replacement category name.
		* @returns `{ library, renamed, reason? }`.
		*/
		function renameCategory(library, oldName, rawNewName) {
			const nextName = String(rawNewName ?? "").trim();
			const categories = effectiveCategories(library.prompts, library.categories);
			if (!categories.includes(oldName)) return {
				library: {
					categories,
					prompts: library.prompts
				},
				renamed: false,
				reason: "missing"
			};
			if (nextName === "") return {
				library: {
					categories,
					prompts: library.prompts
				},
				renamed: false,
				reason: "empty"
			};
			if (nextName === oldName) return {
				library: {
					categories,
					prompts: library.prompts
				},
				renamed: false,
				reason: "unchanged"
			};
			if (categories.includes(nextName)) return {
				library: {
					categories,
					prompts: library.prompts
				},
				renamed: false,
				reason: "duplicate"
			};
			return {
				library: {
					categories: categories.map((name) => name === oldName ? nextName : name),
					prompts: library.prompts.map((row) => row.category === oldName ? {
						...row,
						category: nextName
					} : row)
				},
				renamed: true
			};
		}
		/**
		* Delete a category; prompts inside it become uncategorized (`category: ''`)
		* rather than being deleted.
		* @param library - `{ categories, prompts }`.
		* @param name - category to delete.
		* @returns updated `{ categories, prompts }`.
		*/
		function removeCategory(library, name) {
			return {
				categories: effectiveCategories(library.prompts, library.categories).filter((item) => item !== name),
				prompts: library.prompts.map((row) => row.category === name ? {
					...row,
					category: ""
				} : row)
			};
		}
		/**
		* Move a category one or more positions (`delta = -1` up, `+1` down).
		* @param library - `{ categories, prompts }`.
		* @param name - category to move.
		* @param delta - index offset.
		* @returns updated `{ categories, prompts }`.
		*/
		function moveCategory(library, name, delta) {
			const categories = effectiveCategories(library.prompts, library.categories);
			const from = categories.indexOf(name);
			const to = from + delta;
			if (from < 0 || to < 0 || to >= categories.length) return {
				categories,
				prompts: library.prompts
			};
			const next = [...categories];
			[next[from], next[to]] = [next[to], next[from]];
			return {
				categories: next,
				prompts: library.prompts
			};
		}
		/**
		* Drag-and-drop reorder a category right before (or after) `targetName`.
		* @param library - `{ categories, prompts }`.
		* @param name - dragged category name.
		* @param targetName - drop-target category name.
		* @param after - true to insert after `targetName`, false for before.
		* @returns updated `{ categories, prompts }`.
		*/
		function moveCategoryTo(library, name, targetName, after = false) {
			const categories = effectiveCategories(library.prompts, library.categories);
			if (name === targetName) return {
				categories,
				prompts: library.prompts
			};
			const from = categories.indexOf(name);
			if (from < 0 || !categories.includes(targetName)) return {
				categories,
				prompts: library.prompts
			};
			const next = [...categories];
			next.splice(from, 1);
			const targetAt = next.indexOf(targetName);
			next.splice(targetAt + (after ? 1 : 0), 0, name);
			return {
				categories: next,
				prompts: library.prompts
			};
		}
		/**
		* Find a prompt's array index by its stable `id` (or fall back to index if numeric).
		* @param prompts - prompt array.
		* @param id - stable prompt id.
		* @returns array index, or -1.
		*/
		function findPromptIndex(prompts, id) {
			return prompts.findIndex((row, index) => (row.id ?? `idx-${String(index)}`) === id);
		}
		/**
		* Drag-and-drop reorder one prompt before or after another prompt. When the
		* target sits in a different category, the dragged prompt adopts the target's
		* category automatically.
		* @param library - `{ categories, prompts }`.
		* @param draggedId - id of the dragged prompt.
		* @param targetId - id of the drop-target prompt.
		* @param after - true to place after target, false for before.
		* @returns updated `{ categories, prompts }`.
		*/
		function movePromptTo(library, draggedId, targetId, after = false) {
			if (draggedId === targetId) return library;
			const canonical = canonicalizeLibrary(library.prompts, library.categories);
			const prompts = [...canonical.prompts];
			const from = findPromptIndex(prompts, draggedId);
			const initialTarget = findPromptIndex(prompts, targetId);
			if (from < 0 || initialTarget < 0) return library;
			const targetCategory = typeof prompts[initialTarget].category === "string" ? prompts[initialTarget].category.trim() : "";
			const [moved] = prompts.splice(from, 1);
			const updated = moved.category === targetCategory ? moved : {
				...moved,
				category: targetCategory
			};
			const targetAt = findPromptIndex(prompts, targetId);
			prompts.splice(targetAt + (after ? 1 : 0), 0, updated);
			return {
				categories: canonical.categories,
				prompts
			};
		}
		/**
		* Move a prompt into a target category (for example, dropping onto a category
		* header or empty category zone), placing it at the top of that category.
		* @param library - `{ categories, prompts }`.
		* @param draggedId - id of the dragged prompt.
		* @param targetCategory - destination category name (`''` for uncategorized).
		* @returns updated `{ categories, prompts }`.
		*/
		function movePromptToCategory(library, draggedId, targetCategory) {
			const category = String(targetCategory ?? "").trim();
			const canonical = canonicalizeLibrary(library.prompts, library.categories);
			const prompts = [...canonical.prompts];
			const from = findPromptIndex(prompts, draggedId);
			if (from < 0) return library;
			const [moved] = prompts.splice(from, 1);
			const updated = {
				...moved,
				category
			};
			const firstInCategory = prompts.findIndex((row) => (typeof row.category === "string" ? row.category.trim() : "") === category);
			if (firstInCategory >= 0) prompts.splice(firstInCategory, 0, updated);
			else prompts.push(updated);
			return canonicalizeLibrary(prompts, canonical.categories);
		}
		/**
		* Move a prompt up (`-1`) or down (`+1`) within its own category.
		* @param library - `{ categories, prompts }`.
		* @param promptId - id of the prompt to move.
		* @param delta - `-1` (up) or `+1` (down).
		* @returns updated `{ categories, prompts }`.
		*/
		function movePromptInCategory(library, promptId, delta) {
			const canonical = canonicalizeLibrary(library.prompts, library.categories);
			const prompts = [...canonical.prompts];
			const from = findPromptIndex(prompts, promptId);
			if (from < 0) return library;
			const category = typeof prompts[from].category === "string" ? prompts[from].category.trim() : "";
			const groupIndices = [];
			prompts.forEach((row, index) => {
				if ((typeof row.category === "string" ? row.category.trim() : "") === category) groupIndices.push(index);
			});
			const pos = groupIndices.indexOf(from);
			const targetPos = pos + delta;
			if (pos < 0 || targetPos < 0 || targetPos >= groupIndices.length) return library;
			const targetIndex = groupIndices[targetPos];
			[prompts[from], prompts[targetIndex]] = [prompts[targetIndex], prompts[from]];
			return {
				categories: canonical.categories,
				prompts
			};
		}
		/**
		* Sort prompts by display label within one category, or within every category
		* when `categoryName` is `null`.
		* @param library - `{ categories, prompts }`.
		* @param categoryName - target category (`''` for uncategorized, `null` for all).
		* @returns updated `{ categories, prompts }`.
		*/
		function sortPromptsByTitle(library, categoryName = null) {
			const canonical = canonicalizeLibrary(library.prompts, library.categories);
			const compare = (a, b) => promptLabel(a).localeCompare(promptLabel(b), "zh-CN", {
				numeric: true,
				sensitivity: "base"
			});
			const buckets = new Map(canonical.categories.map((name) => [name, []]));
			const uncategorized = [];
			for (const row of canonical.prompts) {
				const name = typeof row.category === "string" ? row.category.trim() : "";
				if (name !== "" && buckets.has(name)) buckets.get(name).push(row);
				else uncategorized.push(row);
			}
			if (categoryName === null) {
				for (const list of buckets.values()) list.sort(compare);
				uncategorized.sort(compare);
			} else if (categoryName === "") uncategorized.sort(compare);
			else buckets.get(categoryName)?.sort(compare);
			const prompts = [...canonical.categories.flatMap((name) => buckets.get(name) ?? []), ...uncategorized];
			return {
				categories: canonical.categories,
				prompts
			};
		}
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
		* Decode one prompt-library response.
		* @param payload - the parsed JSON, of unknown shape.
		* @returns the rows, ordered categories, file path, and source.
		*/
		function decodePrompts(payload) {
			const source = payload !== null && typeof payload === "object" ? payload : {};
			const rows = Array.isArray(source.prompts) ? source.prompts.flatMap((row) => {
				if (row === null || typeof row !== "object" || typeof row.text !== "string") return [];
				return [{
					title: typeof row.title === "string" ? row.title : "",
					text: row.text,
					category: typeof row.category === "string" ? row.category.trim() : ""
				}];
			}) : [];
			return {
				rows,
				categories: effectiveCategories(rows, Array.isArray(source.categories) ? source.categories : []),
				file: typeof source.file === "string" ? source.file : "",
				source: source.source === "config" ? "config" : "file"
			};
		}
		/**
		* Create the store the menu and the settings section share.
		*
		* The library has one source of truth on the Host, so this store is a cache
		* with a refresh: the menu refreshes when it opens, and a save replaces the
		* cached library with what the Host acknowledged.
		* @returns subscribe/getSnapshot for React, plus `refresh` and `save`.
		*/
		function createPromptState() {
			const listeners = /* @__PURE__ */ new Set();
			let snapshot = {
				status: "loading",
				rows: [],
				categories: [],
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
						categories: decoded.categories,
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
			/**
			* Persist the whole library. Accepts `(rows, categories?)` or `({ prompts, categories? })`.
			* @param input - prompt rows or library object.
			* @param categories - optional category order when `input` is an array.
			* @returns true when accepted by the Host.
			*/
			async function save(input, categories) {
				const body = !Array.isArray(input) && input !== null && typeof input === "object" ? {
					prompts: input.prompts ?? [],
					categories: input.categories ?? []
				} : {
					prompts: input,
					...categories === void 0 ? {} : { categories }
				};
				update({ saving: true });
				try {
					const response = await fetch(PROMPTS_ROUTE, {
						method: "POST",
						headers: {
							"content-type": "application/json",
							accept: "application/json"
						},
						body: JSON.stringify(body)
					});
					const payload = await response.json().catch(() => null);
					if (!response.ok) throw new Error(payload !== null && typeof payload === "object" && typeof payload.error === "string" ? payload.error : `HTTP ${String(response.status)}`);
					const decoded = decodePrompts(payload);
					update({
						status: "ready",
						rows: decoded.rows,
						categories: decoded.categories,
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
		//#region src/client-preview.js
		/**
		* Reusable settings building blocks for the prompt-menu bundle:
		* - `Fold` / `useFolded`: collapsible sections whose state persists in localStorage
		* - `CommitInput`: text input that commits on blur / Enter and reverts on Escape
		* - `PromptMenuPreview`: live preview of the final categorized & sorted menu bar,
		*   supporting drag-and-drop reordering within and across categories plus
		*   keyboard ↑/↓ and quick title sorting.
		* @module dsh-local-prompt-menu/src/client-preview
		*/
		const h$1 = react.createElement;
		/** localStorage key for collapsed settings panels (pure view preference). */
		const FOLD_KEY = "dsh-local-prompt-menu/collapsed";
		function readFolded() {
			try {
				if (typeof localStorage === "undefined") return /* @__PURE__ */ new Set();
				const parsed = JSON.parse(localStorage.getItem(FOLD_KEY) ?? "[]");
				return new Set(Array.isArray(parsed) ? parsed.filter((item) => typeof item === "string") : []);
			} catch {
				return /* @__PURE__ */ new Set();
			}
		}
		/**
		* Persist collapsed block ids per browser without touching `prompts.yml`.
		* @returns `[foldedSet, toggleId, openId]`.
		*/
		function useFolded() {
			const [folded, setFolded] = react.useState(readFolded);
			const persist = (next) => {
				try {
					if (typeof localStorage !== "undefined") localStorage.setItem(FOLD_KEY, JSON.stringify([...next]));
				} catch {}
			};
			return [
				folded,
				react.useCallback((id) => {
					setFolded((prev) => {
						const next = new Set(prev);
						if (next.has(id)) next.delete(id);
						else next.add(id);
						persist(next);
						return next;
					});
				}, []),
				react.useCallback((id) => {
					setFolded((prev) => {
						if (!prev.has(id)) return prev;
						const next = new Set(prev);
						next.delete(id);
						persist(next);
						return next;
					});
				}, [])
			];
		}
		/** Small chevron glyph used by collapsible headers. */
		function IconChevronDown({ className }) {
			return h$1("svg", {
				width: 14,
				height: 14,
				viewBox: "0 0 16 16",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1.3,
				strokeLinecap: "round",
				strokeLinejoin: "round",
				className,
				"aria-hidden": "true",
				focusable: "false"
			}, h$1("path", { d: "M4 6L7.29 9.29C7.68 9.68 8.32 9.68 8.71 9.29L12 6" }));
		}
		/** Small up-arrow icon for move-up actions. */
		function IconArrowUp() {
			return h$1("svg", {
				width: 13,
				height: 13,
				viewBox: "0 0 16 16",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1.4,
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				focusable: "false"
			}, h$1("path", { d: "M8 12.5V3.5M4.5 7L8 3.5L11.5 7" }));
		}
		/** Small down-arrow icon for move-down actions. */
		function IconArrowDown() {
			return h$1("svg", {
				width: 13,
				height: 13,
				viewBox: "0 0 16 16",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1.4,
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				focusable: "false"
			}, h$1("path", { d: "M8 3.5V12.5M4.5 9L8 12.5L11.5 9" }));
		}
		/** Small pencil icon for jumping from a preview row to its editor card. */
		function IconEdit() {
			return h$1("svg", {
				width: 13,
				height: 13,
				viewBox: "0 0 16 16",
				fill: "none",
				stroke: "currentColor",
				strokeWidth: 1.3,
				strokeLinecap: "round",
				strokeLinejoin: "round",
				"aria-hidden": "true",
				focusable: "false"
			}, h$1("path", { d: "M11.2 2.6L13.4 4.8L5.6 12.6L2.6 13.4L3.4 10.4L11.2 2.6Z" }));
		}
		/**
		* Collapsible settings block with chevron header, optional summary, and optional
		* right-aligned action slot.
		*/
		function Fold({ id, folded, onToggle, title, summary, actions, children, className }) {
			const open = !folded.has(id);
			const bodyId = `dsh-pm-fold-${id.replace(/[^a-z0-9_\u4e00-\u9fa5-]/gi, "_")}`;
			return h$1("div", { className: ["dsh-pm-foldWrap", className].filter(Boolean).join(" ") }, h$1("div", { className: "dsh-pm-foldHead" }, h$1("button", {
				type: "button",
				className: "dsh-pm-fold",
				"aria-expanded": open,
				"aria-controls": bodyId,
				onClick: () => {
					onToggle(id);
				}
			}, h$1(IconChevronDown, { className: "dsh-pm-foldChevron" }), title, summary ? h$1("span", { className: "dsh-pm-foldSummary" }, summary) : null), actions ? h$1("span", { className: "dsh-pm-foldActions" }, actions) : null), h$1("div", {
				id: bodyId,
				className: "dsh-pm-foldBody",
				hidden: !open
			}, children));
		}
		/**
		* Single-line text input that commits on blur or Enter and cancels on Escape,
		* matching `dsh-model-picker-control`'s CommitInput ergonomics.
		*/
		function CommitInput({ value, onCommit, placeholder, disabled, className, ...rest }) {
			const [text, setText] = react.useState(value ?? "");
			react.useEffect(() => {
				setText(value ?? "");
			}, [value]);
			const commit = () => {
				const trimmed = text.trim();
				if (trimmed === (value ?? "").trim()) {
					setText(value ?? "");
					return;
				}
				if (onCommit(trimmed) === false) setText(value ?? "");
			};
			return h$1("input", {
				type: "text",
				value: text,
				placeholder,
				disabled,
				className,
				...rest,
				onChange: (event) => {
					setText(event.target.value);
				},
				onBlur: commit,
				onKeyDown: (event) => {
					if (event.key === "Enter") event.currentTarget.blur();
					else if (event.key === "Escape") {
						setText(value ?? "");
						event.currentTarget.blur();
					}
				}
			});
		}
		/**
		* Live preview of the exact sorted & categorized menu bar.
		*
		* Dragging a row's handle drops it before/after another row (moving across
		* categories automatically if dropped in another group), or onto a category
		* heading / empty drop zone to move it into that category.
		*/
		function PromptMenuPreview({ prompts, categories, disabled, onMovePromptTo, onMovePromptToCategory, onMovePromptInCategory, onSortAll, onSortCategory, onJumpToPrompt }) {
			const [query, setQuery] = react.useState("");
			const [drag, setDrag] = react.useState(null);
			const dragRef = react.useRef(null);
			const setDragState = (next) => {
				dragRef.current = next;
				setDrag(next);
			};
			const built = react.useMemo(() => buildMenuSections(prompts, categories, {
				query,
				includeEmptyCategories: query.trim() === "",
				uncategorizedLabel: UNCATEGORIZED_LABEL
			}), [
				prompts,
				categories,
				query
			]);
			const nonEmptyCategoryCount = built.sections.filter((s) => !s.uncategorized && s.items.length > 0).length;
			const totalPrompts = prompts.length;
			const summaryText = built.grouped ? `${String(categories.length)} 个分类（${String(nonEmptyCategoryCount)} 个有内容）· 共 ${String(totalPrompts)} 条提示词` : `共 ${String(totalPrompts)} 条提示词（未设置分类）`;
			const dropAfter = (event) => {
				const rect = event.currentTarget.getBoundingClientRect();
				return event.clientY > rect.top + rect.height / 2;
			};
			const endDrag = () => {
				setDragState(null);
			};
			return h$1("div", { className: "dsh-pm-pvWrap" }, h$1("div", { className: "dsh-pm-row" }, h$1("span", { className: "dsh-pm-hint dsh-pm-grow" }, summaryText), h$1("input", {
				type: "text",
				className: "dsh-pm-pvSearch",
				value: query,
				placeholder: "筛选预览…",
				"aria-label": "筛选预览",
				onChange: (event) => {
					setQuery(event.target.value);
				}
			}), h$1("button", {
				type: "button",
				className: "dsh-pm-btn",
				disabled: disabled || totalPrompts < 2,
				title: "在各自当前分类内按标题排序",
				onClick: onSortAll
			}, "全部按标题排")), built.sections.length === 0 ? h$1("div", { className: "dsh-pm-pvEmpty" }, totalPrompts === 0 ? "还没有提示词。在下方新增条目后，这里会实时展示菜单栏排序结果。" : "没有匹配的预览条目") : h$1("div", {
				className: "dsh-pm-pv",
				role: "list",
				"aria-label": "菜单栏预览"
			}, built.sections.map((section) => {
				const catOver = drag !== null && drag.overKind === "cat" && drag.overId === section.id;
				const showHeading = built.grouped && section.label !== "";
				return h$1("div", {
					key: section.id === "" ? "__uncategorized__" : `cat:${section.id}`,
					role: "group",
					className: "dsh-pm-pvGroup",
					"aria-label": section.label || "提示词列表"
				}, showHeading ? h$1("div", {
					className: "dsh-pm-pvHead",
					"data-drop": catOver ? "into" : void 0,
					onDragOver: (event) => {
						if (dragRef.current === null || disabled) return;
						event.preventDefault();
						if (dragRef.current.overKind !== "cat" || dragRef.current.overId !== section.id) setDragState({
							...dragRef.current,
							overKind: "cat",
							overId: section.id,
							after: false
						});
					},
					onDrop: (event) => {
						const current = dragRef.current;
						if (current === null || disabled) return;
						event.preventDefault();
						setDragState(null);
						onMovePromptToCategory(current.id, section.id);
					}
				}, h$1("span", { className: "dsh-pm-pvHeadTitle" }, section.label), h$1("span", { className: "dsh-pm-pvHeadMeta" }, section.items.length === 0 ? "空分类 · 菜单中暂不显示" : `${String(section.items.length)} 条`), section.items.length > 1 ? h$1("button", {
					type: "button",
					className: "dsh-pm-pvMiniBtn",
					disabled,
					title: `将「${section.label}」内的提示词按标题排序`,
					onClick: () => {
						onSortCategory(section.id);
					}
				}, "按标题排") : null) : null, section.items.length === 0 ? h$1("div", {
					className: "dsh-pm-pvEmptyZone",
					"data-drop": catOver ? "into" : void 0,
					onDragOver: (event) => {
						if (dragRef.current === null || disabled) return;
						event.preventDefault();
						if (dragRef.current.overKind !== "cat" || dragRef.current.overId !== section.id) setDragState({
							...dragRef.current,
							overKind: "cat",
							overId: section.id,
							after: false
						});
					},
					onDrop: (event) => {
						const current = dragRef.current;
						if (current === null || disabled) return;
						event.preventDefault();
						setDragState(null);
						onMovePromptToCategory(current.id, section.id);
					}
				}, "拖动提示词到这里即可归入该分类") : section.items.map((item, pos) => {
					const isDragging = drag !== null && drag.id === item.id;
					const dropState = drag !== null && drag.overKind === "row" && drag.overId === item.id && drag.id !== item.id ? drag.after ? "after" : "before" : void 0;
					const isBlank = String(item.prompt.text ?? "").trim() === "";
					const displayLabel = item.label || "（未命名提示词）";
					const showSnippet = item.snippet !== "" && item.snippet !== item.label;
					return h$1("div", {
						key: item.id,
						role: "listitem",
						className: "dsh-pm-pvRow",
						"data-drop": dropState,
						"data-dragging": isDragging ? "" : void 0,
						"data-blank": isBlank ? "" : void 0,
						onDragOver: (event) => {
							const current = dragRef.current;
							if (current === null || disabled) return;
							event.preventDefault();
							const after = dropAfter(event);
							if (current.overKind !== "row" || current.overId !== item.id || current.after !== after) setDragState({
								...current,
								overKind: "row",
								overId: item.id,
								after
							});
						},
						onDrop: (event) => {
							const current = dragRef.current;
							if (current === null || disabled) return;
							event.preventDefault();
							const after = dropAfter(event);
							setDragState(null);
							if (current.id !== item.id) onMovePromptTo(current.id, item.id, after);
						}
					}, h$1("button", {
						type: "button",
						className: "dsh-pm-pvBtn dsh-pm-pvDrag",
						draggable: !disabled,
						disabled,
						"aria-label": `拖动调整顺序：${displayLabel}`,
						title: "拖动排序，或聚焦后按 ↑ ↓",
						onDragStart: (event) => {
							event.dataTransfer.effectAllowed = "move";
							event.dataTransfer.setData("text/plain", item.id);
							setDragState({
								id: item.id,
								overKind: "row",
								overId: item.id,
								after: false
							});
						},
						onDragEnd: endDrag,
						onKeyDown: (event) => {
							if (event.key === "ArrowUp" || event.key === "ArrowDown") {
								event.preventDefault();
								onMovePromptInCategory(item.id, event.key === "ArrowUp" ? -1 : 1);
							}
						}
					}, "⋮⋮"), h$1("span", { className: "dsh-pm-pvIndex" }, String(pos + 1)), h$1("span", {
						className: "dsh-pm-pvName",
						title: item.prompt.text || displayLabel
					}, h$1("span", { className: "dsh-pm-pvTitle" }, displayLabel), isBlank ? h$1("span", { className: "dsh-pm-pvTag" }, "待填内容") : showSnippet ? h$1("span", { className: "dsh-pm-pvSnippet" }, item.snippet) : null), h$1("span", { className: "dsh-pm-pvRowBtns" }, h$1("button", {
						type: "button",
						className: "dsh-pm-pvBtn",
						disabled: disabled || pos === 0,
						title: "上移",
						"aria-label": `上移：${displayLabel}`,
						onClick: () => {
							onMovePromptInCategory(item.id, -1);
						}
					}, h$1(IconArrowUp)), h$1("button", {
						type: "button",
						className: "dsh-pm-pvBtn",
						disabled: disabled || pos === section.items.length - 1,
						title: "下移",
						"aria-label": `下移：${displayLabel}`,
						onClick: () => {
							onMovePromptInCategory(item.id, 1);
						}
					}, h$1(IconArrowDown)), onJumpToPrompt ? h$1("button", {
						type: "button",
						className: "dsh-pm-pvBtn",
						title: "定位并编辑",
						"aria-label": `编辑：${displayLabel}`,
						onClick: () => {
							onJumpToPrompt(item.id, section.id);
						}
					}, h$1(IconEdit)) : null));
				}));
			})));
		}
		//#endregion
		//#region src/client-settings.js
		/**
		* Settings section for the prompt-menu bundle:
		* 1. Category management & drag-and-drop category ordering
		* 2. Live menu preview showing the exact sorted result, with drag-and-drop
		*    prompt reordering within and across categories
		* 3. Collapsible category-grouped prompt editor
		* 4. Sticky save bar + unsaved-changes leave guard
		* @module dsh-local-prompt-menu/src/client-settings
		*/
		const h = react.createElement;
		let nextDraftUid = 1;
		function allocUid() {
			const id = `p-${String(nextDraftUid)}`;
			nextDraftUid += 1;
			return id;
		}
		/**
		* Convert stored rows + categories into draft state carrying stable row ids.
		* @param snapshot - client store snapshot.
		* @returns `{ categories, prompts }`.
		*/
		function draftFromSnapshot(snapshot) {
			return canonicalizeLibrary((snapshot.rows ?? []).map((row) => ({
				id: allocUid(),
				title: row.title ?? "",
				text: row.text ?? "",
				category: typeof row.category === "string" ? row.category.trim() : ""
			})), snapshot.categories ?? []);
		}
		/**
		* Serialize a library into a comparable JSON fingerprint for dirty detection.
		* @param library - `{ categories, prompts }`.
		* @returns canonical string fingerprint.
		*/
		function serializeComparable(library) {
			const normalized = {
				categories: library.categories ?? [],
				prompts: (library.prompts ?? []).map((row) => ({
					title: String(row.title ?? "").trim(),
					category: String(row.category ?? "").trim(),
					text: String(row.text ?? "")
				}))
			};
			return JSON.stringify(normalized);
		}
		/**
		* Subscribe one component to the shared prompt store.
		* @param state - store returned by `createPromptState`.
		* @returns current snapshot.
		*/
		function usePromptSnapshot$1(state) {
			return react.useSyncExternalStore(react.useCallback((listener) => state.subscribe(listener), [state]), react.useCallback(() => state.getSnapshot(), [state]));
		}
		/**
		* Build the `settings.section` React component for managing prompt categories,
		* menu ordering, live preview, and prompt content.
		* @param state - shared prompt store.
		* @param copy - Chinese copy dictionary.
		* @returns React component.
		*/
		function createSettings(state, copy) {
			return function PromptMenuSettingsPage() {
				const snapshot = usePromptSnapshot$1(state);
				const [draft, setDraft] = react.useState(() => snapshot.status === "ready" ? draftFromSnapshot(snapshot) : {
					categories: [],
					prompts: []
				});
				const [dirty, setDirty] = react.useState(false);
				const [status, setStatus] = react.useState("idle");
				const [newCategoryName, setNewCategoryName] = react.useState("");
				const [categoryNotice, setCategoryNotice] = react.useState("");
				const [catDrag, setCatDrag] = react.useState(null);
				const catDragRef = react.useRef(null);
				const [editorQuery, setEditorQuery] = react.useState("");
				const [editorCategory, setEditorCategory] = react.useState("__all__");
				const [folded, toggleFold, ensureOpen] = useFolded();
				const [leave, setLeave] = react.useState(null);
				const bypassRef = react.useRef(false);
				react.useEffect(() => {
					if (snapshot.status !== "ready" || dirty) return;
					setDraft(draftFromSnapshot(snapshot));
				}, [snapshot, dirty]);
				const savedFingerprint = react.useMemo(() => serializeComparable({
					categories: snapshot.categories,
					prompts: snapshot.rows
				}), [snapshot.categories, snapshot.rows]);
				const updateDraft = react.useCallback((updater) => {
					setCategoryNotice("");
					setStatus("idle");
					setDraft((prev) => {
						const next = updater(prev);
						setDirty(serializeComparable(next) !== savedFingerprint);
						return next;
					});
				}, [savedFingerprint]);
				const discardDraft = react.useCallback(() => {
					setDraft(draftFromSnapshot(snapshot));
					setDirty(false);
					setStatus("idle");
					setCategoryNotice("");
				}, [snapshot]);
				const save = react.useCallback(async () => {
					const cleanedPrompts = draft.prompts.map((row) => ({
						title: row.title.trim(),
						category: row.category.trim(),
						text: row.text
					})).filter((row) => row.text.trim() !== "");
					setStatus("saving");
					const accepted = await state.save({
						prompts: cleanedPrompts,
						categories: draft.categories
					});
					setStatus(accepted ? "saved" : "failed");
					if (accepted) setDirty(false);
					return accepted;
				}, [draft, state]);
				react.useEffect(() => {
					if (!dirty) return void 0;
					const warn = (event) => {
						event.preventDefault();
						event.returnValue = "";
					};
					window.addEventListener("beforeunload", warn);
					return () => {
						window.removeEventListener("beforeunload", warn);
					};
				}, [dirty]);
				react.useEffect(() => {
					if (!dirty) return void 0;
					const PANEL = "[data-shortcut-modal=\"settings\"]";
					const leaving = (target) => {
						if (!(target instanceof Element) || target.closest(PANEL) === null || target.closest(".dsh-pm-settings, .dsh-pm-leave") !== null) return false;
						const button = target.closest("button");
						if (target.closest("nav") !== null) return button !== null && button.getAttribute("aria-current") !== "true";
						if (button !== null) return button === button.parentElement?.lastElementChild && button.parentElement?.parentElement?.parentElement?.matches(PANEL) === true;
						return target.getAttribute("aria-hidden") === "true" && target.parentElement?.getAttribute("role") === "presentation";
					};
					const replay = (fn) => () => {
						bypassRef.current = true;
						try {
							fn();
						} finally {
							bypassRef.current = false;
						}
					};
					const onClick = (event) => {
						if (bypassRef.current || !leaving(event.target)) return;
						event.preventDefault();
						event.stopPropagation();
						const target = event.target.closest("button") ?? event.target;
						setLeave({ resume: replay(() => typeof target.click === "function" ? target.click() : target.dispatchEvent(new MouseEvent("click", {
							bubbles: true,
							cancelable: true
						}))) });
					};
					const onKey = (event) => {
						if (bypassRef.current || event.key !== "Escape" || !(event.target instanceof Element) || event.target.closest(PANEL) === null) return;
						if (/^(INPUT|SELECT|TEXTAREA)$/.test(event.target.tagName) || document.querySelector(".dsh-pm-leave") !== null) return;
						event.preventDefault();
						event.stopPropagation();
						const from = event.target;
						setLeave({ resume: replay(() => {
							from.dispatchEvent(new KeyboardEvent("keydown", {
								key: "Escape",
								bubbles: true,
								cancelable: true
							}));
						}) });
					};
					document.addEventListener("click", onClick, true);
					document.addEventListener("keydown", onKey, true);
					return () => {
						document.removeEventListener("click", onClick, true);
						document.removeEventListener("keydown", onKey, true);
					};
				}, [dirty]);
				const leaveAnd = async (shouldSave) => {
					const go = leave?.resume;
					if (shouldSave) {
						if (!await save()) {
							setLeave(null);
							return;
						}
					} else discardDraft();
					setLeave(null);
					setTimeout(() => {
						go?.();
					}, 0);
				};
				const loading = snapshot.status === "loading";
				const disabled = snapshot.status !== "ready";
				const saving = status === "saving";
				const emptyText = draft.prompts.some((row) => row.text.trim() === "");
				const countByCategory = react.useMemo(() => {
					const counts = /* @__PURE__ */ new Map();
					for (const row of draft.prompts) {
						const key = row.category.trim();
						counts.set(key, (counts.get(key) ?? 0) + 1);
					}
					return counts;
				}, [draft.prompts]);
				const setCatDragState = (next) => {
					catDragRef.current = next;
					setCatDrag(next);
				};
				const handleAddCategory = () => {
					const trimmed = newCategoryName.trim();
					if (trimmed === "") return;
					const result = addCategory(draft, trimmed);
					if (!result.added) {
						if (result.reason === "duplicate") setCategoryNotice(`分类「${trimmed}」已存在`);
						return;
					}
					updateDraft(() => result.library);
					setNewCategoryName("");
				};
				const handleRenameCategory = (oldName, nextName) => {
					const result = renameCategory(draft, oldName, nextName);
					if (!result.renamed) {
						if (result.reason === "duplicate") setCategoryNotice(`分类「${nextName}」已存在`);
						return false;
					}
					updateDraft(() => result.library);
					if (editorCategory === oldName) setEditorCategory(nextName);
					return true;
				};
				const handleRemoveCategory = (name) => {
					updateDraft((prev) => removeCategory(prev, name));
					if (editorCategory === name) setEditorCategory("__all__");
				};
				const addPrompt = (category = "") => {
					const nextId = allocUid();
					const cleanCategory = category === "__all__" ? "" : category;
					updateDraft((prev) => ({
						...prev,
						prompts: [...prev.prompts, {
							id: nextId,
							title: "",
							text: "",
							category: cleanCategory
						}]
					}));
					ensureOpen("prompts");
					ensureOpen(`cat:${cleanCategory}`);
					setTimeout(() => {
						const el = document.getElementById(`dsh-pm-edit-${nextId}`);
						el?.scrollIntoView({
							behavior: "smooth",
							block: "nearest"
						});
						(el?.querySelector("input"))?.focus();
					}, 0);
				};
				const editPrompt = (id, field, value) => {
					updateDraft((prev) => ({
						...prev,
						prompts: prev.prompts.map((row) => row.id === id ? {
							...row,
							[field]: value
						} : row)
					}));
					if (field === "category") ensureOpen(`cat:${value}`);
				};
				const removePrompt = (id) => {
					updateDraft((prev) => ({
						...prev,
						prompts: prev.prompts.filter((row) => row.id !== id)
					}));
				};
				const jumpToPrompt = (id, categoryId) => {
					ensureOpen("prompts");
					ensureOpen(`cat:${categoryId}`);
					setEditorQuery("");
					setEditorCategory("__all__");
					setTimeout(() => {
						const el = document.getElementById(`dsh-pm-edit-${id}`);
						el?.scrollIntoView({
							behavior: "smooth",
							block: "center"
						});
						(el?.querySelector("input"))?.focus();
					}, 20);
				};
				const editorBuilt = react.useMemo(() => buildMenuSections(draft.prompts, draft.categories, {
					query: editorQuery,
					categoryFilter: editorCategory === "__all__" ? null : editorCategory,
					includeEmptyCategories: editorQuery.trim() === "" && editorCategory !== "",
					uncategorizedLabel: UNCATEGORIZED_LABEL
				}), [
					draft.prompts,
					draft.categories,
					editorQuery,
					editorCategory
				]);
				const foldProps = {
					folded,
					onToggle: toggleFold
				};
				const catDropAfter = (event) => {
					const rect = event.currentTarget.getBoundingClientRect();
					return event.clientY > rect.top + rect.height / 2;
				};
				const statusNode = snapshot.error !== null && status === "failed" ? h("span", {
					className: "dsh-pm-status",
					"data-tone": "error",
					role: "alert"
				}, `${copy.failed}：${snapshot.error}`) : emptyText ? h("span", {
					className: "dsh-pm-status",
					"data-tone": "warn"
				}, copy.emptyText) : saving ? h("span", { className: "dsh-pm-status" }, copy.saving) : dirty ? h("span", {
					className: "dsh-pm-status",
					"data-tone": "warn"
				}, copy.unsaved) : status === "saved" ? h("span", { className: "dsh-pm-status dsh-pm-hint" }, copy.saved) : h("span", { className: "dsh-pm-status dsh-pm-hint" }, copy.synced);
				return h("section", { className: "dsh-pm-settings" }, h("div", { className: "dsh-pm-topMeta" }, h("p", { className: "dsh-pm-hint" }, loading ? copy.loading : copy.intro), snapshot.file !== "" ? h("p", { className: "dsh-pm-hint" }, `${copy.storage}：${snapshot.file}`) : null, snapshot.error !== null && status !== "failed" ? h("p", { className: "dsh-pm-warn" }, `${copy.loadFailed}：${snapshot.error} `, h(_deepseek_ai_dsh_client_ui_primitives.Button, {
					variant: "ghost",
					size: "sm",
					onClick: () => {
						state.refresh();
					}
				}, copy.retry)) : null, snapshot.source === "config" && snapshot.status === "ready" ? h("p", { className: "dsh-pm-note" }, copy.legacy) : null), h("section", { className: "dsh-pm-sec" }, h(Fold, {
					id: "categories",
					...foldProps,
					title: h("h3", null, copy.categoriesTitle),
					summary: draft.categories.length === 0 ? "未分类" : `${String(draft.categories.length)} 个分类`
				}, h("div", { className: "dsh-pm-hint" }, copy.categoriesHint), h("div", { className: "dsh-pm-card" }, draft.categories.length === 0 ? h("div", { className: "dsh-pm-hint" }, copy.categoriesEmpty) : draft.categories.map((catName, index) => {
					const dropState = catDrag !== null && catDrag.over === catName && catDrag.name !== catName ? catDrag.after ? "after" : "before" : void 0;
					const count = countByCategory.get(catName) ?? 0;
					return h("div", {
						key: catName,
						className: "dsh-pm-catRow",
						"data-drop": dropState,
						"data-dragging": catDrag !== null && catDrag.name === catName ? "" : void 0,
						onDragOver: (event) => {
							const current = catDragRef.current;
							if (current === null || disabled) return;
							event.preventDefault();
							const after = catDropAfter(event);
							if (current.over !== catName || current.after !== after) setCatDragState({
								...current,
								over: catName,
								after
							});
						},
						onDrop: (event) => {
							const current = catDragRef.current;
							if (current === null || disabled) return;
							event.preventDefault();
							const after = catDropAfter(event);
							setCatDragState(null);
							if (current.name !== catName) updateDraft((prev) => moveCategoryTo(prev, current.name, catName, after));
						}
					}, h("button", {
						type: "button",
						className: "dsh-pm-handle",
						draggable: !disabled,
						disabled,
						"aria-label": `拖动调整分类顺序：${catName}`,
						title: "拖动调整顺序，或聚焦后按 ↑ ↓",
						onDragStart: (event) => {
							event.dataTransfer.effectAllowed = "move";
							event.dataTransfer.setData("text/plain", catName);
							setCatDragState({
								name: catName,
								over: catName,
								after: false
							});
						},
						onDragEnd: () => {
							setCatDragState(null);
						},
						onKeyDown: (event) => {
							if (event.key === "ArrowUp" || event.key === "ArrowDown") {
								event.preventDefault();
								updateDraft((prev) => moveCategory(prev, catName, event.key === "ArrowUp" ? -1 : 1));
							}
						}
					}, "⋮⋮"), h(CommitInput, {
						className: "dsh-pm-catInput",
						value: catName,
						disabled,
						"aria-label": `分类名称：${catName}`,
						onCommit: (nextName) => handleRenameCategory(catName, nextName)
					}), h("span", { className: "dsh-pm-catCount" }, `${String(count)} 条`), h("span", { className: "dsh-pm-catArrows" }, h("button", {
						type: "button",
						className: "dsh-pm-pvBtn",
						disabled: disabled || index === 0,
						title: "上移分类",
						"aria-label": `上移分类：${catName}`,
						onClick: () => {
							updateDraft((prev) => moveCategory(prev, catName, -1));
						}
					}, h(IconArrowUp)), h("button", {
						type: "button",
						className: "dsh-pm-pvBtn",
						disabled: disabled || index === draft.categories.length - 1,
						title: "下移分类",
						"aria-label": `下移分类：${catName}`,
						onClick: () => {
							updateDraft((prev) => moveCategory(prev, catName, 1));
						}
					}, h(IconArrowDown))), h("button", {
						type: "button",
						className: "dsh-pm-btn",
						disabled: disabled || count < 2,
						title: "将该分类下的提示词按标题排序",
						onClick: () => {
							updateDraft((prev) => sortPromptsByTitle(prev, catName));
						}
					}, "按标题排"), h("button", {
						type: "button",
						className: "dsh-pm-btn dsh-pm-danger",
						disabled,
						title: "删除分类（条目会移至未分类）",
						onClick: () => {
							handleRemoveCategory(catName);
						}
					}, copy.remove));
				}), h("div", { className: "dsh-pm-row" }, h("input", {
					type: "text",
					className: "dsh-pm-grow",
					value: newCategoryName,
					disabled,
					placeholder: copy.categoryPlaceholder,
					"aria-label": copy.categoryAdd,
					onChange: (event) => {
						setNewCategoryName(event.target.value);
						setCategoryNotice("");
					},
					onKeyDown: (event) => {
						if (event.key === "Enter") handleAddCategory();
					}
				}), h("button", {
					type: "button",
					className: "dsh-pm-btn",
					disabled: disabled || newCategoryName.trim() === "",
					onClick: handleAddCategory
				}, copy.categoryAdd)), categoryNotice !== "" ? h("div", {
					className: "dsh-pm-status",
					"data-tone": "warn",
					role: "status"
				}, categoryNotice) : null))), h("section", { className: "dsh-pm-sec" }, h(Fold, {
					id: "preview",
					...foldProps,
					title: h("h3", null, copy.previewTitle),
					summary: `${String(draft.prompts.length)} 条提示词`
				}, h("div", { className: "dsh-pm-hint" }, copy.previewHint), h("div", { className: "dsh-pm-card" }, h(PromptMenuPreview, {
					prompts: draft.prompts,
					categories: draft.categories,
					disabled,
					onMovePromptTo: (draggedId, targetId, after) => {
						updateDraft((prev) => movePromptTo(prev, draggedId, targetId, after));
					},
					onMovePromptToCategory: (draggedId, targetCat) => {
						updateDraft((prev) => movePromptToCategory(prev, draggedId, targetCat));
					},
					onMovePromptInCategory: (id, delta) => {
						updateDraft((prev) => movePromptInCategory(prev, id, delta));
					},
					onSortAll: () => {
						updateDraft((prev) => sortPromptsByTitle(prev, null));
					},
					onSortCategory: (catName) => {
						updateDraft((prev) => sortPromptsByTitle(prev, catName));
					},
					onJumpToPrompt: jumpToPrompt
				})))), h("section", { className: "dsh-pm-sec" }, h(Fold, {
					id: "prompts",
					...foldProps,
					title: h("h3", null, copy.editorTitle),
					summary: `${String(draft.prompts.length)} 条`
				}, h("div", { className: "dsh-pm-hint" }, copy.editorHint), h("div", { className: "dsh-pm-row" }, h("input", {
					type: "text",
					className: "dsh-pm-grow",
					value: editorQuery,
					placeholder: "筛选标题或内容…",
					"aria-label": "筛选提示词",
					onChange: (event) => {
						setEditorQuery(event.target.value);
					}
				}), draft.categories.length > 0 ? h("select", {
					value: editorCategory,
					"aria-label": "按分类筛选",
					onChange: (event) => {
						setEditorCategory(event.target.value);
					}
				}, h("option", { value: "__all__" }, "全部分类"), draft.categories.map((catName) => h("option", {
					key: catName,
					value: catName
				}, catName)), h("option", { value: "" }, UNCATEGORIZED_LABEL)) : null, h("button", {
					type: "button",
					className: "dsh-pm-btn",
					disabled,
					onClick: () => {
						addPrompt(editorCategory);
					}
				}, copy.add)), h("div", { className: "dsh-pm-cards" }, editorBuilt.sections.length === 0 ? h("div", { className: "dsh-pm-card" }, h("div", { className: "dsh-pm-hint" }, draft.prompts.length === 0 ? "还没有提示词，点击「新增一条」开始创建。" : "当前筛选条件下没有提示词。")) : editorBuilt.sections.map((section) => {
					const groupId = `cat:${section.id}`;
					const groupTitle = section.label || "全部提示词";
					return h("div", {
						key: groupId,
						className: "dsh-pm-card"
					}, h(Fold, {
						id: groupId,
						...foldProps,
						title: h("span", { className: "dsh-pm-sub" }, groupTitle),
						summary: `${String(section.items.length)} 条`,
						actions: h("button", {
							type: "button",
							className: "dsh-pm-btn dsh-pm-addMini",
							disabled,
							title: `在「${groupTitle}」中新增一条提示词`,
							onClick: () => {
								addPrompt(section.id);
							}
						}, "+ 新增")
					}, section.items.length === 0 ? h("div", { className: "dsh-pm-hint" }, "该分类下暂无提示词，可点右侧「+ 新增」或在上方预览里拖入。") : section.items.map((item, pos) => {
						const row = item.prompt;
						return h("div", {
							key: row.id,
							id: `dsh-pm-edit-${row.id}`,
							className: "dsh-pm-edit"
						}, h("div", { className: "dsh-pm-editBar" }, h("span", { className: "dsh-pm-editNum" }, `#${String(pos + 1)}`), h("input", {
							type: "text",
							className: "dsh-pm-title-input",
							value: row.title,
							placeholder: copy.titlePlaceholder,
							"aria-label": copy.title,
							disabled,
							onChange: (event) => {
								editPrompt(row.id, "title", event.target.value);
							}
						}), h("select", {
							className: "dsh-pm-catSelect",
							value: row.category,
							"aria-label": copy.category,
							disabled,
							onChange: (event) => {
								editPrompt(row.id, "category", event.target.value);
							}
						}, h("option", { value: "" }, UNCATEGORIZED_LABEL), draft.categories.map((catName) => h("option", {
							key: catName,
							value: catName
						}, catName))), h("button", {
							type: "button",
							className: "dsh-pm-pvBtn",
							disabled: disabled || pos === 0,
							title: "上移",
							"aria-label": "上移",
							onClick: () => {
								updateDraft((prev) => movePromptInCategory(prev, row.id, -1));
							}
						}, h(IconArrowUp)), h("button", {
							type: "button",
							className: "dsh-pm-pvBtn",
							disabled: disabled || pos === section.items.length - 1,
							title: "下移",
							"aria-label": "下移",
							onClick: () => {
								updateDraft((prev) => movePromptInCategory(prev, row.id, 1));
							}
						}, h(IconArrowDown)), h("button", {
							type: "button",
							className: "dsh-pm-btn dsh-pm-danger",
							disabled,
							onClick: () => {
								removePrompt(row.id);
							}
						}, copy.remove)), h("textarea", {
							className: "dsh-pm-text-input",
							value: row.text,
							placeholder: copy.textPlaceholder,
							"aria-label": copy.text,
							rows: 3,
							disabled,
							onChange: (event) => {
								editPrompt(row.id, "text", event.target.value);
							}
						}));
					})));
				})))), leave !== null && typeof document !== "undefined" ? (0, react_dom.createPortal)(h("div", {
					className: "dsh-pm-leave",
					role: "presentation"
				}, h("div", {
					className: "dsh-pm-leaveCard",
					role: "alertdialog",
					"aria-modal": "true",
					"aria-label": copy.leaveTitle
				}, h("h4", null, copy.leaveTitle), h("div", null, copy.leaveBody), h("div", { className: "dsh-pm-leaveBtns" }, h("button", {
					type: "button",
					autoFocus: true,
					onClick: () => {
						setLeave(null);
					}
				}, copy.leaveStay), h("button", {
					type: "button",
					onClick: () => {
						leaveAnd(false);
					}
				}, copy.leaveDiscard), h("button", {
					type: "button",
					className: "dsh-pm-primary",
					disabled: emptyText || saving,
					onClick: () => {
						leaveAnd(true);
					}
				}, copy.leaveSave)))), document.body) : null, h("div", { className: "dsh-pm-savebar" }, statusNode, h("span", { className: "dsh-pm-grow" }), h("button", {
					type: "button",
					className: "dsh-pm-btn",
					disabled: !dirty || saving,
					onClick: discardDraft
				}, copy.discard), h("button", {
					type: "button",
					className: "dsh-pm-btn dsh-pm-primary",
					disabled: disabled || !dirty || saving || emptyText,
					onClick: () => {
						save();
					}
				}, saving ? copy.saving : copy.save)));
			};
		}
		//#endregion
		//#region src/client.js
		/**
		* Browser half of the local prompt-menu bundle: the composer tool-row button,
		* the categorized & searchable prompt popover, and the settings section for
		* categorizing, sorting, previewing, and editing prompts.
		*
		* The library lives in the Host's prompt file, so this half fetches it through
		* the plugin route and posts the whole library back on save; nothing here reads
		* or writes the profile patch. Picking a prompt inserts its text through the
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
		const POPOVER_WIDTH = 360;
		/** Gap kept between the popover and the viewport edge. */
		const VIEWPORT_MARGIN = 8;
		/** Chinese copy. The deployment is Chinese-only, so the dictionary is used directly. */
		const ZH = {
			trigger: "提示词",
			search: "搜索提示词或分类",
			allCategories: "全部",
			emptyList: "还没有提示词。到 设置 → 提示词菜单 里添加，或直接编辑 prompts.yml。",
			noMatch: "没有匹配的提示词",
			settingsNav: "提示词菜单",
			intro: "这里的提示词会按分类与顺序出现在输入框左侧的按钮里；点选后插入到按下按钮前的光标位置。",
			storage: "存储文件",
			legacy: "当前列表来自旧配置，保存后会写入 prompts.yml，从此以文件为准。",
			categoriesTitle: "分类与菜单顺序",
			categoriesHint: "拖动左侧手柄调整分类在菜单栏中的先后顺序（也可聚焦手柄后按 ↑ ↓）；改名会同步更新分类下的条目；删除分类不会删除提示词（移入「未分类」）。",
			categoriesEmpty: "还没有分类。新建分类后，即可为提示词分组并调整分类顺序。",
			categoryPlaceholder: "新建分类，例如「日常流程」「需求与澄清」「代码审查」",
			categoryAdd: "新建分类",
			category: "分类",
			previewTitle: "菜单栏预览与排序结果",
			previewHint: "这里实时展示菜单栏最终的分类与排序结果。拖动左侧手柄可在分类内排序，也可跨分类拖放到其他分组或分类标题上（也可聚焦手柄后按 ↑ ↓）。",
			editorTitle: "提示词内容编辑",
			editorHint: "按分类折叠管理每条提示词的标题、所属分类与正文内容。",
			add: "新增一条",
			remove: "删除",
			save: "保存",
			discard: "放弃修改",
			saving: "保存中…",
			saved: "已保存",
			synced: "与文件同步",
			unsaved: "有未保存的更改",
			failed: "保存失败，草稿已保留",
			loading: "正在读取提示词…",
			loadFailed: "读取提示词失败",
			retry: "重试",
			title: "标题",
			text: "内容",
			titlePlaceholder: "标题（菜单里显示的名字）",
			textPlaceholder: "要插入的内容",
			emptyText: "存在内容为空的行，请填写内容或删除空行后再保存",
			leaveTitle: "有未保存的更改",
			leaveBody: "离开前是否保存对提示词分类与排序的修改？",
			leaveStay: "继续编辑",
			leaveDiscard: "放弃更改",
			leaveSave: "保存并离开"
		};
		/** Stable empty lists so an unready store never looks changed to React. */
		const EMPTY_PROMPTS = Object.freeze([]);
		const EMPTY_CATEGORIES = Object.freeze([]);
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
		* Build the composer trigger and its categorized searchable popover.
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
				const categories = snapshot.status === "error" ? EMPTY_CATEGORIES : snapshot.categories;
				const [open, setOpen] = react.useState(false);
				const [query, setQuery] = react.useState("");
				const [activeCategory, setActiveCategory] = react.useState(null);
				const [anchor, setAnchor] = react.useState(null);
				const spanRef = react.useRef(null);
				const buttonRef = react.useRef(null);
				const surfaceRef = react.useRef(null);
				const inputRef = react.useRef(null);
				const close = react.useCallback(() => {
					setOpen(false);
					setQuery("");
					setActiveCategory(null);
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
					setActiveCategory(null);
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
				const onPopoverKeyDown = (event) => {
					if (event.key === "Enter" && document.activeElement === inputRef.current) {
						event.preventDefault();
						rowButtons()[0]?.click();
						return;
					}
					if (event.key !== "ArrowDown" && event.key !== "ArrowUp") return;
					const rows = rowButtons();
					if (rows.length === 0) return;
					const focused = document.activeElement;
					if (focused !== inputRef.current && !rows.includes(focused)) return;
					event.preventDefault();
					const at = rows.indexOf(focused);
					rows[event.key === "ArrowDown" ? at < 0 ? 0 : Math.min(at + 1, rows.length - 1) : at < 0 ? rows.length - 1 : Math.max(at - 1, 0)]?.focus();
				};
				const allBuilt = react.useMemo(() => buildMenuSections(prompts, categories, { uncategorizedLabel: UNCATEGORIZED_LABEL }), [prompts, categories]);
				const visible = react.useMemo(() => buildMenuSections(prompts, categories, {
					query,
					categoryFilter: activeCategory,
					uncategorizedLabel: UNCATEGORIZED_LABEL
				}), [
					prompts,
					categories,
					query,
					activeCategory
				]);
				if (inputActions === void 0) return null;
				const showCategoryPills = allBuilt.grouped && allBuilt.sections.length > 1;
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
						maxHeight: "min(440px, 64vh)",
						overflow: "hidden"
					};
				})();
				const popover = open && popoverStyle !== void 0 ? (0, react_dom.createPortal)(react.createElement(_deepseek_ai_dsh_client_ui_primitives.MenuSurface, {
					ref: surfaceRef,
					className: "dsh-pm-pop",
					style: popoverStyle,
					role: "dialog",
					"aria-label": ZH.trigger,
					onKeyDown: onPopoverKeyDown
				}, react.createElement("div", { className: "dsh-pm-search" }, react.createElement(_deepseek_ai_dsh_client_ui_primitives.Input, {
					ref: inputRef,
					value: query,
					placeholder: ZH.search,
					"aria-label": ZH.search,
					onChange: (event) => {
						setQuery(event.target.value);
					}
				})), showCategoryPills ? react.createElement("div", {
					className: "dsh-pm-pills",
					role: "tablist",
					"aria-label": ZH.category
				}, react.createElement("button", {
					type: "button",
					role: "tab",
					className: "dsh-pm-pill",
					"aria-selected": activeCategory === null,
					onClick: () => {
						setActiveCategory(null);
						inputRef.current?.focus();
					}
				}, ZH.allCategories), allBuilt.sections.map((section) => react.createElement("button", {
					key: section.id === "" ? "__uncat__" : section.id,
					type: "button",
					role: "tab",
					className: "dsh-pm-pill",
					"aria-selected": activeCategory === section.id,
					onClick: () => {
						setActiveCategory((current) => current === section.id ? null : section.id);
						inputRef.current?.focus();
					}
				}, section.label))) : null, react.createElement("div", {
					className: "dsh-pm-list",
					role: "menu"
				}, visible.items.length === 0 ? react.createElement("p", { className: "dsh-pm-empty" }, prompts.length === 0 ? ZH.emptyList : ZH.noMatch) : visible.sections.map((section) => {
					const rows = section.items.map((item) => react.createElement(_deepseek_ai_dsh_client_ui_primitives.MenuItemButton, {
						key: `${String(item.index)}-${item.label}`,
						title: item.prompt.text,
						onSelect: () => {
							insert(item.prompt);
						}
					}, react.createElement("span", { className: "dsh-pm-title" }, item.label)));
					if (!visible.grouped || section.label === "") return react.createElement(react.Fragment, { key: "__flat__" }, rows);
					return react.createElement("section", {
						key: section.id === "" ? "__uncategorized__" : `sec:${section.id}`,
						role: "group",
						className: "dsh-pm-group",
						"aria-label": section.label
					}, react.createElement("div", { className: "dsh-pm-group-head" }, section.label), rows);
				}))), document.body) : null;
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
		/** Style tag id, so activation never injects a second copy. */
		const STYLE_ID = `${ID}/client-styles.css`;
		/**
		* The plugin's stylesheet: composer trigger, categorized popover, and settings
		* page (categories, live preview, collapsible grouped editor, sticky save bar).
		*/
		const CSS = `
.dsh-pm-trigger{display:grid;place-items:center;flex:none;width:28px;height:28px;padding:0;border:none;border-radius:999px;background:var(--dsw-specific-selector);color:var(--dsw-alias-label-primary);cursor:pointer}
.dsh-pm-trigger:hover,.dsh-pm-trigger[aria-expanded="true"]{opacity:.86}
.dsh-pm-trigger:focus-visible{outline:2px solid currentColor;outline-offset:2px}
.dsh-pm-pop{z-index:70}
.dsh-pm-search{padding:8px 8px 4px}
.dsh-pm-pills{display:flex;align-items:center;gap:4px;padding:2px 8px 6px;overflow-x:auto;scrollbar-width:none;flex:none}
.dsh-pm-pills::-webkit-scrollbar{display:none}
.dsh-pm-pill{flex:none;height:22px;padding:0 8px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.28));border-radius:999px;background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;line-height:20px;cursor:pointer;white-space:nowrap}
.dsh-pm-pill:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary)}
.dsh-pm-pill[aria-selected="true"]{background:var(--dsw-alias-state-business-primary,#4d6bfe);border-color:transparent;color:#fff;font-weight:500}
.dsh-pm-list{min-height:0;overflow-y:auto;padding:4px}
.dsh-pm-group{position:relative}
.dsh-pm-group+.dsh-pm-group{margin-top:4px}
.dsh-pm-group-head{--dsh-pm-hd:rgba(0,0,0,.06);position:sticky;top:0;z-index:1;margin:4px 2px 2px;padding:3px 10px;border-radius:var(--dsw-radius-md,8px);background:linear-gradient(90deg,var(--dsh-pm-hd),transparent 92%),var(--dsw-alias-menu-group-header-fill,transparent);color:var(--dsw-alias-label-primary);font-size:12px;line-height:18px;font-weight:600;letter-spacing:.02em}
body[data-ds-dark-theme] .dsh-pm-group-head{--dsh-pm-hd:rgba(255,255,255,.10)}
.dsh-pm-empty{margin:0;padding:16px 12px;text-align:center;font-size:13px;line-height:1.5;color:var(--dsw-alias-label-tertiary)}
.dsh-pm-title{display:block;overflow:hidden;text-overflow:ellipsis;white-space:nowrap}

.dsh-pm-settings{min-width:0;max-width:780px;box-sizing:border-box;display:flex;flex-direction:column;gap:20px;padding:2px 2px 28px;color:var(--dsw-alias-label-primary);font-size:13px;line-height:20px}
.dsh-pm-topMeta{display:flex;flex-direction:column;gap:4px}
.dsh-pm-sec{display:flex;flex-direction:column;gap:8px;min-width:0}
.dsh-pm-settings h3{margin:0;font-size:14px;line-height:20px;font-weight:600}
.dsh-pm-sub{font-weight:600;font-size:13px}
.dsh-pm-hint{margin:0;font-size:12px;line-height:18px;color:var(--dsw-alias-label-tertiary,var(--dsw-alias-label-secondary));word-break:break-word}
.dsh-pm-note{margin:0;font-size:12px;color:var(--dsw-alias-label-secondary)}
.dsh-pm-warn{margin:0;font-size:12px;color:var(--dsw-alias-state-error-primary,var(--dsw-alias-label-error,#d9534f))}
.dsh-pm-status{font-size:12px;line-height:18px}
.dsh-pm-status[data-tone="error"]{color:var(--dsw-alias-state-error-primary,#d9534f)}
.dsh-pm-status[data-tone="warn"]{color:var(--dsw-alias-state-warning-primary,#d9a300)}

.dsh-pm-cards{display:flex;flex-direction:column;gap:10px;min-width:0}
.dsh-pm-card{container-type:inline-size;min-width:0;box-sizing:border-box;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.28));border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-alias-bg-layer-1,transparent);padding:10px 12px;display:flex;flex-direction:column;gap:8px}
.dsh-pm-row{display:flex;align-items:center;gap:8px;flex-wrap:wrap;min-height:28px}
.dsh-pm-grow{flex:1;min-width:120px}
.dsh-pm-settings input[type="text"],.dsh-pm-settings select{height:28px;box-sizing:border-box;padding:0 8px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.28));border-radius:var(--dsw-radius-md,8px);background:var(--dsw-alias-bg-layer-1,transparent);color:inherit;font:inherit;font-size:13px}
.dsh-pm-settings input[type="text"]:focus,.dsh-pm-settings select:focus,.dsh-pm-text-input:focus{outline:none;border-color:var(--dsw-alias-state-business-primary,#4d6bfe)}
.dsh-pm-btn{height:28px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.28));border-radius:var(--dsw-radius-md,8px);background:transparent;color:inherit;font:inherit;font-size:12px;cursor:pointer;white-space:nowrap}
.dsh-pm-btn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.dsh-pm-btn:disabled{opacity:.4;cursor:default}
.dsh-pm-danger{color:var(--dsw-alias-state-error-primary,#d9534f)}
.dsh-pm-primary:not(:disabled){background:var(--dsw-alias-state-business-primary,#4d6bfe);border-color:transparent;color:#fff}
.dsh-pm-primary:hover:not(:disabled){opacity:.9}
.dsh-pm-addMini{height:24px;padding:0 8px;font-size:11px}

.dsh-pm-foldWrap{display:flex;flex-direction:column;gap:8px;min-width:0}
.dsh-pm-foldHead{display:flex;align-items:center;gap:6px;min-width:0}
.dsh-pm-fold{flex:1;min-width:0;display:flex;align-items:center;gap:6px;padding:2px 4px;margin:0 -4px;border:0;border-radius:var(--dsw-radius-md,8px);background:transparent;color:inherit;font:inherit;text-align:left;cursor:pointer}
.dsh-pm-fold:hover,.dsh-pm-fold:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));outline:none}
.dsh-pm-foldChevron{flex:none;color:var(--dsw-alias-label-tertiary);transition:transform .12s}
.dsh-pm-fold[aria-expanded="false"] .dsh-pm-foldChevron{transform:rotate(-90deg)}
.dsh-pm-foldSummary{color:var(--dsw-alias-label-tertiary);font-size:12px;font-weight:400;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;min-width:0}
.dsh-pm-foldActions{flex:none;display:flex;align-items:center}
.dsh-pm-foldBody{display:flex;flex-direction:column;gap:8px;min-width:0}
.dsh-pm-foldBody[hidden]{display:none}

.dsh-pm-catRow{display:grid;grid-template-columns:22px minmax(120px,1fr) 44px 54px auto auto;align-items:center;column-gap:8px;padding:3px 4px;border-radius:var(--dsw-radius-md,8px);border-top:2px solid transparent;border-bottom:2px solid transparent}
@container (max-width:520px){.dsh-pm-catRow{grid-template-columns:22px minmax(90px,1fr) 38px auto auto;column-gap:6px}.dsh-pm-catArrows{display:none}}
.dsh-pm-catRow>*{min-width:0}
.dsh-pm-catRow[data-drop="before"]{border-top-color:var(--dsw-alias-state-business-primary,#4d6bfe)}
.dsh-pm-catRow[data-drop="after"]{border-bottom-color:var(--dsw-alias-state-business-primary,#4d6bfe)}
.dsh-pm-catRow[data-dragging]{opacity:.45}
.dsh-pm-catInput{width:100%}
.dsh-pm-catCount{color:var(--dsw-alias-label-tertiary);font-size:12px;text-align:right;white-space:nowrap;font-variant-numeric:tabular-nums}
.dsh-pm-catArrows{display:inline-flex;align-items:center;gap:2px}
.dsh-pm-handle{flex:none;width:22px;height:28px;border:0;background:transparent;color:var(--dsw-alias-label-tertiary);cursor:grab;font-size:15px;line-height:28px;padding:0;border-radius:var(--dsw-radius-md,8px)}
.dsh-pm-handle:hover:not(:disabled),.dsh-pm-handle:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary);outline:none}
.dsh-pm-handle:active{cursor:grabbing}

.dsh-pm-pvWrap{display:flex;flex-direction:column;gap:8px;min-width:0}
.dsh-pm-pvSearch{width:168px;max-width:100%}
.dsh-pm-pv{max-height:420px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;padding:6px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.22));border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-menu-surface-fill,var(--dsw-alias-bg-layer-1,transparent))}
.dsh-pm-pvGroup{display:flex;flex-direction:column;gap:2px}
.dsh-pm-pvHead{--dsh-pm-hd:rgba(0,0,0,.06);display:flex;align-items:center;gap:8px;padding:4px 8px;margin:2px 0;border-radius:var(--dsw-radius-md,8px);background:linear-gradient(90deg,var(--dsh-pm-hd),transparent 94%);border:1.5px solid transparent}
body[data-ds-dark-theme] .dsh-pm-pvHead{--dsh-pm-hd:rgba(255,255,255,.10)}
.dsh-pm-pvHead[data-drop="into"]{border-color:var(--dsw-alias-state-business-primary,#4d6bfe);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
.dsh-pm-pvHeadTitle{font-size:12px;font-weight:600;color:var(--dsw-alias-label-primary)}
.dsh-pm-pvHeadMeta{font-size:11px;color:var(--dsw-alias-label-tertiary);flex:1;min-width:0}
.dsh-pm-pvMiniBtn{height:22px;padding:0 7px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.28));border-radius:var(--dsw-radius-md,6px);background:transparent;color:var(--dsw-alias-label-secondary);font:inherit;font-size:11px;cursor:pointer;white-space:nowrap}
.dsh-pm-pvMiniBtn:hover:not(:disabled){background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary)}
.dsh-pm-pvEmpty{padding:18px 12px;text-align:center;font-size:12px;color:var(--dsw-alias-label-tertiary)}
.dsh-pm-pvEmptyZone{padding:8px 10px;margin:2px 4px 4px;border:1px dashed var(--dsw-alias-border-l4,rgba(127,127,127,.35));border-radius:var(--dsw-radius-md,8px);font-size:12px;color:var(--dsw-alias-label-tertiary);text-align:center}
.dsh-pm-pvEmptyZone[data-drop="into"]{border-color:var(--dsw-alias-state-business-primary,#4d6bfe);background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12));color:var(--dsw-alias-label-primary)}
.dsh-pm-pvRow{display:flex;align-items:center;gap:6px;min-height:32px;padding:2px 6px 2px 2px;border-radius:var(--dsw-radius-md,8px);border-top:2px solid transparent;border-bottom:2px solid transparent}
.dsh-pm-pvRow:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.10))}
.dsh-pm-pvRow[data-drop="before"]{border-top-color:var(--dsw-alias-state-business-primary,#4d6bfe)}
.dsh-pm-pvRow[data-drop="after"]{border-bottom-color:var(--dsw-alias-state-business-primary,#4d6bfe)}
.dsh-pm-pvRow[data-dragging]{opacity:.45}
.dsh-pm-pvRow[data-blank] .dsh-pm-pvTitle{opacity:.6;font-style:italic}
.dsh-pm-pvIndex{flex:none;width:20px;text-align:right;font-size:11px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums}
.dsh-pm-pvName{flex:1;min-width:0;display:flex;align-items:baseline;gap:8px;overflow:hidden}
.dsh-pm-pvTitle{flex:none;max-width:55%;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:13px;color:var(--dsw-alias-label-primary)}
.dsh-pm-pvSnippet{flex:1;min-width:0;overflow:hidden;text-overflow:ellipsis;white-space:nowrap;font-size:11px;color:var(--dsw-alias-label-tertiary)}
.dsh-pm-pvTag{flex:none;padding:0 6px;border-radius:999px;font-size:10px;line-height:16px;background:rgba(217,163,0,.16);color:var(--dsw-alias-state-warning-primary,#b78103)}
.dsh-pm-pvRowBtns{flex:none;display:inline-flex;align-items:center;gap:2px}
.dsh-pm-pvBtn{flex:none;width:24px;height:24px;display:inline-flex;align-items:center;justify-content:center;padding:0;border:0;border-radius:var(--dsw-radius-md,6px);background:transparent;color:var(--dsw-alias-label-tertiary);cursor:pointer}
.dsh-pm-pvBtn:hover:not(:disabled),.dsh-pm-pvBtn:focus-visible{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.14));color:var(--dsw-alias-label-primary);outline:none}
.dsh-pm-pvBtn:disabled{opacity:.3;cursor:default}
.dsh-pm-pvDrag{cursor:grab;font-size:15px;line-height:24px}
.dsh-pm-pvDrag:active{cursor:grabbing}

.dsh-pm-edit{display:flex;flex-direction:column;gap:8px;padding:10px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.26));border-radius:10px;background:var(--dsw-alias-bg-layer-1,transparent)}
.dsh-pm-editBar{display:flex;align-items:center;gap:6px;flex-wrap:wrap}
.dsh-pm-editNum{flex:none;font-size:11px;color:var(--dsw-alias-label-tertiary);font-variant-numeric:tabular-nums;min-width:24px}
.dsh-pm-title-input{flex:1;min-width:140px}
.dsh-pm-catSelect{flex:none;width:132px;max-width:100%}
.dsh-pm-text-input{width:100%;box-sizing:border-box;font:inherit;font-size:13px;color:var(--dsw-alias-label-primary);background:transparent;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.28));border-radius:8px;padding:6px 8px;resize:vertical;min-height:64px;line-height:1.55}

.dsh-pm-savebar{position:sticky;bottom:0;z-index:2;display:flex;align-items:center;gap:8px;padding:10px 12px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.28));border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-alias-bg-layer-1,#fff);box-shadow:0 4px 16px rgba(0,0,0,.08)}
body[data-ds-dark-theme] .dsh-pm-savebar{background:var(--dsw-alias-bg-layer-1,#1e1e22);box-shadow:0 4px 16px rgba(0,0,0,.35)}

.dsh-pm-leave{position:fixed;inset:0;z-index:3000;display:flex;align-items:center;justify-content:center;background:rgba(0,0,0,.45)}
.dsh-pm-leaveCard{box-sizing:border-box;width:min(360px,calc(100vw - 32px));padding:16px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.28));border-radius:var(--dsw-radius-lg,12px);background:var(--dsw-alias-bg-layer-1,#fff);color:var(--dsw-alias-label-primary);display:flex;flex-direction:column;gap:8px;font-size:13px;line-height:20px;box-shadow:0 12px 40px rgba(0,0,0,.4)}
.dsh-pm-leaveCard h4{margin:0;font-size:14px;font-weight:600}
.dsh-pm-leaveBtns{display:flex;justify-content:flex-end;gap:8px;flex-wrap:wrap;margin-top:8px}
.dsh-pm-leaveCard button{height:28px;padding:0 10px;border:.5px solid var(--dsw-alias-border-l4,rgba(127,127,127,.28));border-radius:var(--dsw-radius-md,8px);background:transparent;color:inherit;font:inherit;cursor:pointer}
.dsh-pm-leaveCard button:hover{background:var(--dsw-alias-interactive-bg-hover,rgba(127,127,127,.12))}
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
			}, createSettings(state, ZH)));
		}
		//#endregion
		exports.apply = apply;
		exports.inject = inject;
		return module.exports;
	}
});

//# sourceMappingURL=client.js.map