export const calls = (window.__routerCalls = window.__routerCalls || []);
export function go(name, params = {}) { calls.push({ name, params }); window.dispatchEvent(new CustomEvent('stub-go', { detail: { name, params } })); }
export function current() { return { name: 'stub', params: {} }; }
