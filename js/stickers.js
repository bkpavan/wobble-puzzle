// 60 original emoji stickers, 12 per page. All emoji are Unicode <= 13 (render on iOS 16).

export const PAGES = [
  { id: 'dinos', title: 'Dinos' },
  { id: 'dragons', title: 'Dragons & Castles' },
  { id: 'space', title: 'Space' },
  { id: 'ocean', title: 'Ocean' },
  { id: 'silly', title: 'Silly Stuff' },
];

const s = (id, emoji, page, name) => ({ id, emoji, page, name });

export const STICKERS = [
  s('trex', '🦖', 'dinos', 'T-Rex'), s('longneck', '🦕', 'dinos', 'Long Neck'), s('dinoegg', '🥚', 'dinos', 'Dino Egg'),
  s('bone', '🦴', 'dinos', 'Big Bone'), s('volcano', '🌋', 'dinos', 'Volcano'), s('palm', '🌴', 'dinos', 'Palm Tree'),
  s('lizard', '🦎', 'dinos', 'Lizard'), s('turtle', '🐢', 'dinos', 'Turtle'), s('paws', '🐾', 'dinos', 'Paw Prints'),
  s('fern', '🌿', 'dinos', 'Fern'), s('croc', '🐊', 'dinos', 'Crocodile'), s('dinolunch', '🍖', 'dinos', 'Dino Lunch'),

  s('dragon', '🐉', 'dragons', 'Dragon'), s('castle', '🏰', 'dragons', 'Castle'), s('crown', '👑', 'dragons', 'Crown'),
  s('shield', '🛡️', 'dragons', 'Shield'), s('magicball', '🔮', 'dragons', 'Magic Ball'), s('wizard', '🧙', 'dragons', 'Wizard'),
  s('fairy', '🧚', 'dragons', 'Fairy'), s('unicorn', '🦄', 'dragons', 'Unicorn'), s('key', '🗝️', 'dragons', 'Golden Key'),
  s('gem', '💎', 'dragons', 'Sparkly Gem'), s('elf', '🧝', 'dragons', 'Elf'), s('royalcake', '🍰', 'dragons', 'Royal Cake'),

  s('rocket', '🚀', 'space', 'Rocket'), s('moon', '🌙', 'space', 'Moon'), s('star', '⭐', 'space', 'Star'),
  s('planet', '🪐', 'space', 'Ringed Planet'), s('earth', '🌍', 'space', 'Earth'), s('alien', '👽', 'space', 'Alien'),
  s('ufo', '🛸', 'space', 'Flying Saucer'), s('comet', '☄️', 'space', 'Comet'), s('shootingstar', '🌠', 'space', 'Shooting Star'),
  s('sun', '🌞', 'space', 'Sun'), s('astronaut', '👩‍🚀', 'space', 'Astronaut'), s('telescope', '🔭', 'space', 'Telescope'),

  s('octopus', '🐙', 'ocean', 'Octopus'), s('fish', '🐠', 'ocean', 'Tropical Fish'), s('whale', '🐳', 'ocean', 'Whale'),
  s('dolphin', '🐬', 'ocean', 'Dolphin'), s('crab', '🦀', 'ocean', 'Crab'), s('shell', '🐚', 'ocean', 'Seashell'),
  s('shark', '🦈', 'ocean', 'Shark'), s('puffer', '🐡', 'ocean', 'Puffer Fish'), s('squid', '🦑', 'ocean', 'Squid'),
  s('anchor', '⚓', 'ocean', 'Anchor'), s('wave', '🌊', 'ocean', 'Big Wave'), s('sailboat', '⛵', 'ocean', 'Sailboat'),

  s('goofy', '🤪', 'silly', 'Goofy Face'), s('pizza', '🍕', 'silly', 'Pizza'), s('duck', '🦆', 'silly', 'Duck'),
  s('balloon', '🎈', 'silly', 'Balloon'), s('icecream', '🍦', 'silly', 'Ice Cream'), s('cupcake', '🧁', 'silly', 'Cupcake'),
  s('party', '🥳', 'silly', 'Party Face'), s('frog', '🐸', 'silly', 'Frog'), s('penguin', '🐧', 'silly', 'Penguin'),
  s('banana', '🍌', 'silly', 'Banana'), s('puzzle', '🧩', 'silly', 'Puzzle Piece'), s('donut', '🍩', 'silly', 'Donut'),
];

const BY_ID = new Map(STICKERS.map((x) => [x.id, x]));

/** @param {string} id @returns {{id:string,emoji:string,page:string,name:string}|undefined} */
export function getSticker(id) {
  return BY_ID.get(id);
}

/** @param {string} pageId @returns {object[]} the 12 stickers on a page */
export function stickersOnPage(pageId) {
  return STICKERS.filter((x) => x.page === pageId);
}
