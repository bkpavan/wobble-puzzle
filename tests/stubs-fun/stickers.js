const M = { trex: ['\u{1F996}', 'T-Rex'], rocket: ['\u{1F680}', 'Rocket'], whale: ['\u{1F433}', 'Whale'], dragon: ['\u{1F409}', 'Dragon'] };
export function getSticker(id) { const m = M[id]; return m ? { id, emoji: m[0], name: m[1], page: 'dinos' } : undefined; }
