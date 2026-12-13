/**
 * Spinner verbs for the "working…" line of a chat, as in the Claude Code spinner.
 * The list is the Claude Code default verbs plus five themes (Absurd, Animals, Coffee, Cooking, Sci-Fi) of
 * github.com/wynandw87/claude-code-spinner-verbs.
 */
export const SPINNER_VERBS = [
  'Accomplishing', 'Actioning', 'Actualizing', 'Architecting', 'Baking', 'Beaming', "Beboppin'", 'Befuddling',
  'Billowing', 'Blanching', 'Bloviating', 'Boogieing', 'Boondoggling', 'Booping', 'Bootstrapping', 'Brewing',
  'Burrowing', 'Calculating', 'Canoodling', 'Caramelizing', 'Cascading', 'Catapulting', 'Cerebrating', 'Channeling',
  'Channelling', 'Choreographing', 'Churning', 'Clauding', 'Coalescing', 'Cogitating', 'Combobulating', 'Composing',
  'Computing', 'Concocting', 'Considering', 'Contemplating', 'Cooking', 'Crafting', 'Creating', 'Crunching',
  'Crystallizing', 'Cultivating', 'Deciphering', 'Deliberating', 'Determining', 'Dilly-dallying', 'Discombobulating',
  'Doing', 'Doodling', 'Drizzling', 'Ebbing', 'Effecting', 'Elucidating', 'Embellishing', 'Enchanting', 'Envisioning',
  'Evaporating', 'Fermenting', 'Fiddle-faddling', 'Finagling', 'Flambeing', 'Flibbertigibbeting', 'Flowing',
  'Flummoxing', 'Fluttering', 'Forging', 'Forming', 'Frolicking', 'Frosting', 'Gallivanting', 'Galloping',
  'Garnishing', 'Generating', 'Germinating', 'Gitifying', 'Grooving', 'Gusting', 'Harmonizing', 'Hashing', 'Hatching',
  'Herding', 'Honking', 'Hullaballooing', 'Hyperspacing', 'Ideating', 'Imagining', 'Improvising', 'Incubating',
  'Inferring', 'Infusing', 'Ionizing', 'Jitterbugging', 'Julienning', 'Kneading', 'Leavening', 'Levitating',
  'Lollygagging', 'Manifesting', 'Marinating', 'Meandering', 'Metamorphosing', 'Misting', 'Moonwalking', 'Moseying',
  'Mulling', 'Mustering', 'Musing', 'Nebulizing', 'Nesting', 'Newspapering', 'Noodling', 'Nucleating', 'Orbiting',
  'Orchestrating', 'Osmosing', 'Perambulating', 'Percolating', 'Perusing', 'Philosophising', 'Photosynthesizing',
  'Pollinating', 'Pondering', 'Pontificating', 'Pouncing', 'Precipitating', 'Prestidigitating', 'Processing',
  'Proofing', 'Propagating', 'Puttering', 'Puzzling', 'Quantumizing', 'Razzle-dazzling', 'Razzmatazzing',
  'Recombobulating', 'Reticulating', 'Roosting', 'Ruminating', 'Sauteing', 'Scampering', 'Schlepping', 'Scurrying',
  'Seasoning', 'Shenaniganing', 'Shimmying', 'Simmering', 'Skedaddling', 'Sketching', 'Slithering', 'Smooshing',
  'Sock-hopping', 'Spelunking', 'Spinning', 'Sprouting', 'Stewing', 'Sublimating', 'Swirling', 'Swooping',
  'Symbioting', 'Synthesizing', 'Tempering', 'Thinking', 'Thundering', 'Tinkering', 'Tomfoolering', 'Topsy-turvying',
  'Transfiguring', 'Transmuting', 'Twisting', 'Undulating', 'Unfurling', 'Unravelling', 'Vibing', 'Waddling',
  'Wandering', 'Warping', 'Whatchamacalliting', 'Whirlpooling', 'Whirring', 'Whisking', 'Wibbling', 'Working',
  'Wrangling', 'Zesting', 'Zigzagging', 'Flibberblasting', 'Zoopaloozing', 'Blurmflurping', 'Quibblewomping',
  'Splutterglooping', 'Fizzlewhacking', 'Gobbledygooking', 'Womperjawing', 'Glimmerfizzing', 'Zorpifying',
  'Blibbering', 'Glumphing', 'Squiffering', 'Gromflomiting', 'Snazzlewhopping', 'Bumblefrizzling', 'Quibblequazzing',
  'Skittersplonking', 'Glimmerglonking', 'Flooperdoodling', 'Spitting like a llama', 'Clicking like a dolphin',
  'Sliding like an otter', 'Squirreling', 'Beavering', 'Pouncing like a fox', 'Soaring like an eagle',
  'Rolling like a panda', 'Boxing like a kangaroo', 'Standing guard like a meerkat', 'Hanging like a sloth',
  'Juggling pebbles like an otter', 'Waddling like a penguin', 'Fox-trotting', 'Taking a cat nap', 'Prowling',
  'Pulling espresso shots', 'Pouring latte art', 'French-pressing', 'Grinding beans', 'Brewing a pour-over',
  'Steaming milk', 'Cold-brewing', 'Pressing an Aeropress', 'Cupping', 'Tamping the shot', 'Weighing the dose',
  'Dicing', 'Mincing', 'Chopping', 'Chiffonading', 'Braising', 'Searing', 'Poaching', 'Broiling', 'Grilling',
  'Stir-frying', 'Deep-frying', 'Pan-frying', 'Sous-viding', 'Deglazing', 'Emulsifying', 'Basting', 'Plating',
  'Pureeing', 'Straining', 'Spatchcocking', 'Tenderizing', 'Parboiling', 'Sweating', 'Scalding', 'Griddling',
  'Grating', 'Peeling', 'Trimming', 'Dredging', 'Rendering', 'Torching', 'Scoring', 'Trussing', 'Shucking', 'Coring',
  'Pitting', 'Teleporting', 'Wormholing', 'Hyperdriving', 'Lightspeeding', 'Quantumleaping', 'Astrogating',
  'Planetforming', 'Nanoswarming', 'Warp-driving', 'Lightsabering', 'Phasing', 'Time-warping', 'Hypershifting',
  'Hopping nebulae', 'Blasting photons', 'Firing the tractor beam'
];
/** How long one verb stays on the screen, in milliseconds. */
export const VERB_MS = 6000;
const shown = { slot: -1, verb: 'Working' };
/** Gives the verb for the time `now`: a random verb that stays the same for VERB_MS. `rnd` gives a number from 0 to 1. */
export function spinnerVerb(now = Date.now(), rnd = Math.random) {
  const slot = Math.floor(now / VERB_MS);
  if (shown.slot !== slot) {
    let i = Math.floor(rnd() * SPINNER_VERBS.length) % SPINNER_VERBS.length;
    if (SPINNER_VERBS[i] === shown.verb) i = (i + 1) % SPINNER_VERBS.length;   // never the same verb twice in a row
    Object.assign(shown, { slot, verb: SPINNER_VERBS[i] });
  }
  return shown.verb;
}
