// Clean, kid-safe jokes written to work when read aloud by a voice.
// Themes: dinos, dragons, space, ocean, puzzles, magic, general.

const J = (theme, list) => list.map(([setup, punchline], i) => ({ id: `${theme}-${i + 1}`, setup, punchline, theme }));

export const JOKES = [
  ...J('dinos', [
    ['What do you call a sleeping dinosaur?', 'A dino-snore!'],
    ['What do you call a dinosaur that never gives up?', 'A try, try, try-ceratops!'],
    ['What do you call a dinosaur with a really big vocabulary?', 'A thesaurus!'],
    ['What do you call a dinosaur that smashes everything?', 'Tyrannosaurus wrecks!'],
    ['Why can\'t a T-Rex clap?', 'Its arms are way too tiny!'],
    ['Knock knock. Who\'s there? Dino. Dino who?', 'Dino-saur is knocking, so open the door!'],
    ['What kind of music do dinosaurs like?', 'Rock and roar!'],
    ['Why did the dinosaur wear red sneakers?', 'Its green ones were in the wash!'],
    ['What is big, green, and wears a tutu?', 'A dino-ballerina!'],
    ['Why did the dinosaur eat the trampoline?', 'It wanted a bouncy snack!'],
    ['Why did the dinosaur paint its claws?', 'To look claw-some!'],
    ['What do you call a dinosaur in a cowboy hat?', 'Tyrannosaurus Tex!'],
    ['What did the dinosaur order at the pizza shop?', 'Pepper-oni-saurus pizza!'],
    ['Why did the dinosaur cross the road?', 'Because chickens had not been invented yet!'],
  ]),
  ...J('dragons', [
    ['What do you call a dragon that makes breakfast?', 'A toast-er!'],
    ['Why are dragons always tired?', 'They keep dragon their feet!'],
    ['Knock knock. Who\'s there? Dragon. Dragon who?', 'Stop dragon your feet and open the door!'],
    ['What did the dragon say to the marshmallow?', 'Let\'s toast!'],
    ['Why don\'t dragons ever get cold?', 'They carry their own campfire!'],
    ['What is a dragon\'s favorite fruit?', 'Dragon fruit, of course!'],
    ['Why do dragons love birthday parties?', 'They can light all the candles at once!'],
    ['What is a dragon\'s favorite game?', 'Hot potato!'],
    ['What does a dragon say when it is happy?', 'That is fire-tastic!'],
    ['Why was the dragon so good at piano?', 'It had perfect scales!'],
    ['How does a dragon say hello?', 'Hot to see you!'],
    ['Why did the knight invite the dragon to dinner?', 'To toast the bread!'],
    ['What do you call a very, very small dragon?', 'A dragonfly!'],
    ['Why did the dragon sit next to the fire?', 'It wanted to be cool!'],
  ]),
  ...J('space', [
    ['How does the moon cut its hair?', 'Eclipse it!'],
    ['Why did the sun go to school?', 'To get a little brighter!'],
    ['What is an astronaut\'s favorite part of a computer?', 'The space bar!'],
    ['Why did the cow go to space?', 'To see the moooon!'],
    ['What kind of music do planets sing?', 'Nep-tunes!'],
    ['Knock knock. Who\'s there? Moon. Moon who?', 'Moon over and let me in!'],
    ['Why is the moon so rich?', 'It has lots of quarters!'],
    ['How do you throw a party in space?', 'You planet!'],
    ['Why did the alien bring a ladder?', 'To reach the stars!'],
    ['What did the alien say to the garden?', 'Take me to your weeder!'],
    ['What kind of star wears sunglasses?', 'A rock star!'],
    ['What did Saturn say to Earth?', 'Give me a ring sometime!'],
    ['What do you call an alien with three eyes?', 'An aliiien!'],
    ['Why do astronauts love noon?', 'It is time for launch!'],
    ['Why did the moon skip dinner?', 'It was already full!'],
  ]),
  ...J('ocean', [
    ['Why are fish so smart?', 'They live in schools!'],
    ['What did the ocean say to the beach?', 'Nothing, it just waved!'],
    ['What do you call a fish in a bow tie?', 'So-fish-ticated!'],
    ['What does a shark like with peanut butter?', 'Jellyfish!'],
    ['Knock knock. Who\'s there? Orca. Orca who?', 'Orca-y, I will open the door myself!'],
    ['Why won\'t the crab share its toys?', 'Because it is shellfish!'],
    ['What do you call an octopus that loves to hug?', 'A hug-topus!'],
    ['What is the best way to talk to a fish?', 'Drop it a line!'],
    ['What subject do mermaids love most?', 'Algae-bra!'],
    ['How do fish get to school?', 'By octo-bus!'],
    ['Where do fish keep their money?', 'In the river bank!'],
    ['What is a pirate\'s favorite letter?', 'You think it is R, but it is the sea!'],
    ['Why did the dolphin cross the ocean?', 'To get to the other tide!'],
    ['Why did the starfish become famous?', 'It was a real star!'],
    ['What is a fish\'s favorite instrument?', 'The bass guitar!'],
  ]),
  ...J('puzzles', [
    ['Why was the jigsaw puzzle so happy?', 'It finally found its missing piece!'],
    ['Why do jigsaw puzzles love to dance?', 'They are always doing the jig!'],
    ['Why did the puzzle piece go to the party?', 'To meet its match!'],
    ['What did one puzzle piece say to the other?', 'Let\'s stick together!'],
    ['Why did the jigsaw laugh so hard?', 'It fell to pieces!'],
    ['Knock knock. Who\'s there? Piece. Piece who?', 'Piece of cake, now open the door!'],
    ['What game do puzzle pieces love most?', 'Hide and seek!'],
    ['Why did the puzzle piece go to the gym?', 'To get in shape!'],
    ['How does a puzzle piece say hello?', 'Nice to piece you!'],
    ['What do you call a puzzle that tells jokes?', 'A pun-zzle!'],
    ['Why did the puzzle piece go to the doctor?', 'It was feeling a bit edgy!'],
    ['Why do puzzle pieces make great friends?', 'They always fit in!'],
    ['Why was the puzzle piece so confident?', 'It knew exactly where it belonged!'],
    ['What is a puzzle\'s favorite food?', 'Pizza, because it comes in pieces!'],
    ['Why was the corner piece so proud?', 'It was always on the edge of something great!'],
  ]),
  ...J('magic', [
    ['What do you call a wizard who loves to nap?', 'A snooze-ard!'],
    ['Why did the wizard bring a ladder to class?', 'To reach the high spells!'],
    ['What is a wizard\'s favorite kind of candy?', 'Abra-cadabra-nanas!'],
    ['Why was the owl the best mail carrier?', 'It always gave a hoot about delivery!'],
    ['What did the owl say when it dropped the mail?', 'Whoooo made this mess?'],
    ['Why did the broomstick fall asleep?', 'It was super sweepy!'],
    ['What do you call a magic book that tells jokes?', 'A pun-tastic spellbook!'],
    ['Why did the potion go to school?', 'It wanted to be a little bit brew-tiful!'],
    ['What do you get if you cross a wizard with a frog?', 'A hop-sorcerer!'],
    ['Why was the cauldron so giggly?', 'It was full of bubble trouble!'],
    ['What is a wizard\'s favorite thing to eat for lunch?', 'Wand-erful sandwiches!'],
    ['Why did the wizard hat feel so proud?', 'It was always on top of things!'],
    ['What do you call a spell that makes you giggle?', 'A hee-hex!'],
    ['What did the unicorn say to the wizard?', 'You are a magic-ally great friend!'],
  ]),
  ...J('general', [
    ['Why did the banana go to the doctor?', 'It was not peeling well!'],
    ['What do you call a bear with no teeth?', 'A gummy bear!'],
    ['Why did the cookie go to the nurse?', 'It felt crummy!'],
    ['What do you call a sleeping bull?', 'A bulldozer!'],
    ['Knock knock. Who\'s there? Lettuce. Lettuce who?', 'Lettuce in, it is cold out here!'],
    ['Why did the scarecrow win a prize?', 'He was outstanding in his field!'],
    ['What do you call a funny mountain?', 'Hill-arious!'],
    ['Why did the teddy bear say no to dessert?', 'She was already stuffed!'],
    ['What has hands but can\'t clap?', 'A clock!'],
    ['What kind of tree fits in your hand?', 'A palm tree!'],
    ['Why do bees have sticky hair?', 'They use honeycombs!'],
  ]),
];

export const THEMES = ['dinos', 'dragons', 'space', 'ocean', 'puzzles', 'magic', 'general'];

/**
 * Pick a joke. Prefers an unseen joke of the theme; if the theme is used up (or unknown),
 * falls back to any unseen joke; if everything was seen, any joke of the theme (or any joke).
 * @param {string} theme
 * @param {string[]|Set<string>} [seenIds]
 * @param {() => number} [rng]
 */
export function pickJoke(theme, seenIds = [], rng = Math.random) {
  const seen = seenIds instanceof Set ? seenIds : new Set(seenIds || []);
  const pick = (arr) => arr[Math.min(arr.length - 1, Math.floor(rng() * arr.length))];
  const inTheme = JOKES.filter((j) => j.theme === theme);
  const unseenTheme = inTheme.filter((j) => !seen.has(j.id));
  if (unseenTheme.length) return pick(unseenTheme);
  const unseenAny = JOKES.filter((j) => !seen.has(j.id));
  if (unseenAny.length) return pick(unseenAny);
  return pick(inTheme.length ? inTheme : JOKES);
}
