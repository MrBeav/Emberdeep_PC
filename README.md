# Emberdeep PC

The PC edition of [Emberdeep](https://github.com/MrBeav/Emberdeep), a 3D dungeon-building and management game for the browser. You are a dungeon keeper: dig out the rock, claim it with ember, build rooms, attract creatures and fight off the heroes who come to put your fire out. Everything in it is original: the creatures, heroes, names and art.

This edition is made for a desktop PC with a proper graphics card, played with mouse and keyboard in Chrome, Edge or Firefox. It runs on current Three.js (r187) and draws every frame through an HDR pipeline with physically based materials, soft shadows from the key light, the fire and the torches, ambient occlusion, light haze round every flame, bloom, a colour grade and MSAA plus SMAA. The phone version stays in the original repo.

**Play:** https://mrbeav.github.io/Emberdeep_PC/ once GitHub Pages is turned on for this repo (Settings > Pages > Deploy from branch > main), or serve the folder yourself (see [Tech](#tech)).

## Contents
- [The twist: ember and lanterns](#the-twist-ember-and-lanterns)
- [Modes](#modes)
- [Your dungeon](#your-dungeon)
- [Rooms](#rooms)
- [Creatures](#creatures)
- [Keeping creatures happy](#keeping-creatures-happy)
- [Heroes](#heroes)
- [Prisoners and graves](#prisoners-and-graves)
- [Spells](#spells)
- [Traps and doors](#traps-and-doors)
- [Research](#research)
- [The rival keeper](#the-rival-keeper)
- [Campaign](#campaign)
- [Multiplayer](#multiplayer)
- [Showcase and Creature viewer](#showcase-and-creature-viewer)
- [Options](#options)
- [Controls](#controls)
- [Saving](#saving)
- [Tech](#tech), [Credits](#credits), [Backups](#backups)

## The twist: ember and lanterns
Every tile your Scuttlers claim catches **ember**. Ember is your mana: it pays for spells. On your ember floor your creatures hit 25% harder, move faster and heal, and heroes slowly burn. **Lanternbearer** heroes douse ember as they walk, and a doused room stops working until you claim it back. Your dungeon's heart is a **fire**. If it goes out, you lose.

## Modes
From the main menu:

| Mode | What it is |
| --- | --- |
| **Continue** | Carries on your last solo game. |
| **Campaign** | Roguelite runs of 10 depths. See [Campaign](#campaign). |
| **Skirmish** | One dungeon set up the way you like: difficulty (Easy, Normal, Hard, Brutal), starting gold (1,000, 1,500 or 3,000), gold seams, layout (Classic, Lake, Ridge, Tunnels, Gold rush or random), terrain (Caverns, Waterways, Flooded keep, Lava fields), opponents (Heroes, Rival keeper or both), fog of war, victory (burn the altar, or burn it or survive 6 raids) and a map seed. |
| **Tutorial** | Teaches the basics step by step: digging, claiming, rooms, the hand, slapping and possession. |
| **Multiplayer** | Versus or co-op with a friend online. See [Multiplayer](#multiplayer). |
| **Showcase** | Every room built at its biggest size and every creature, with no enemies. |
| **Creature viewer** | Look at every creature and hero model and play its animations. |
| **Load game** | Opens one of your 3 save slots. |

You win a normal game by burning the hero's **Sun Altar** in their fortress (or by surviving the raids, if that's the victory you picked).

## Your dungeon
- **Dig:** point at rock or gold and the mouse becomes a pickaxe. Click or drag to mark it, and your Scuttlers dig it out. Gold seams give gold. **Gem seams** never run out.
- **Claim:** Scuttlers turn dug floor next to your territory into ember floor. Claim the purple **portal** to open it; creatures arrive through it.
- **Gold:** Scuttlers carry gold to your Treasury. Your fire stores 1,500 gold on its own, and each Treasury tile holds 400 more.
- **Fortify:** Scuttlers reinforce the rock walls around your territory. Raiders can still break through, but it takes them about five times longer.
- **The hand:** click creatures to pick them up (8 at most; they hang beside the mouse) and click or right-click your floor to drop them. **Right-click** a creature to slap it, which makes it work faster for a while, at the cost of a little health and happiness.
- **Sell:** sell back room tiles, traps and doors for part of their cost.
- **Fog of war:** rock and heroes you haven't seen stay hidden until your Scuttlers and creatures explore.
- **Map:** every normal map is 72 x 72 tiles (the Showcase is 56 x 56), with a minimap in the corner. Tap it to jump there.

## Rooms
Paint rooms on your ember floor. A room works once it has **4 or more joined tiles**, and gets better as it grows:

| Size | Name | Bonus |
| --- | --- | --- |
| 4+ tiles | Room | Works |
| 8+ tiles | **Great** room | 15% better, with a centerpiece |
| 16+ tiles | **Grand** room | 30% better, with a bigger animated centerpiece |

The bonus means more gold per Treasury tile, faster sleep, eating, research, training and prisoner conversion, more ember from Shrines and more traps per Workshop.

| Room | Cost per tile | What it does | Unlocked by |
| --- | --- | --- | --- |
| **Treasury** | 40 | Stores 400 gold per tile. Ashdrakes love a big one. | Start |
| **Den** | 50 | One bed per creature. Without beds, no creature will come. | Start |
| **Feastery** | 60 | Cave hens and piglets feed hungry creatures. | Start |
| **Library** | 80 | Creatures research new spells and rooms here. Lined with bookshelves; big ones get a floating tome. | Start |
| **Training Ground** | 90 | Creatures train up to level 6. Each trainee costs 1 gold every 3 seconds. A sparring pit, training dummies and weapon racks. | Research |
| **Ember Shrine** | 120 | More ember income and storage. Lanternbearers can't douse ember within 3 tiles of it. | Research |
| **Prison** | 70 | Each tile holds one knocked-out hero, who slowly turns to your side. | Research |
| **Workshop** | 100 | Lets you place traps and doors. Every tile supports 2 traps. | Research |
| **Graveyard** | 90 | Heroes slain on your ember are buried here. Every 4 graves raises a Gravewight. | Research |
| **Temple** | 110 | Unhappy creatures pray here and cheer up. | Research |
| **Proving Pit** | 130 | Creatures of level 6 and up fight bouts here to reach level 10. The loser is knocked out for a while, never killed. Each bout costs 15 gold. Drop a prisoner in to fight: it dies if it loses, and joins you after three wins. | Research |
| **Wooden Bridge** | 40 | Builds across water from your ember floor. Doesn't need 4 tiles. Won't take lava. | Free on maps with water |
| **Stone Bridge** | 90 | Builds across water or lava. Doesn't need 4 tiles. | Research (maps with lava) |

## Creatures
Creatures come through your portal when you have a room they want. They need a bed in your Den, food from your Feastery and their wages. They level up by training (up to level 6), then by fighting heroes or bouts in the Proving Pit (up to level 10), and get 12% stronger with each level. Each level takes more experience than the last: in a large Training Ground a creature reaches level 4 in about 4 to 5 minutes and level 6 in about 15.

| Creature | Comes when you have | Likes | Can't stand | Works in | Special move | Notes |
| --- | --- | --- | --- | --- | --- | --- |
| **Scuttler** | You start with 4. Summon more with a spell. | | | Digging, claiming, carrying gold | | Your workers. They dig, claim floor, fortify walls, carry gold and drag knocked-out heroes to Prison. No wages. |
| **Gnarl** | Any Den | Training Ground | Mothwitch | Training Ground | **Ground slam:** hits and stuns heroes around it | Tough, cheap melee fighter (wage 40). |
| **Cinderwisp** | A Feastery of 6 | Ember Shrine | Bonewarden | Training Ground, Library | **Fire burst:** blasts a group of heroes | Floating fire spirit that shoots fireballs (wage 60). |
| **Mothwitch** | A Library of 6 | Library | Cinderwisp | Library, Training Ground | **Sleep dust:** puts a group of heroes to sleep | Your best researcher. Ranged (wage 50). |
| **Bonewarden** | A Training Ground of 9 | Graveyard | Cindermonk | Training Ground | **Bone guard:** shields itself when hurt | Slow, very tough tank (wage 90). |
| **Ashdrake** | A Den of 16 and a Treasury of 12 | Treasury | Gnarl | Training Ground, Library | **Fire breath:** burns every hero in a cone | Your strongest creature. Big, ranged (wage 150). |
| **Gravewight** | A Graveyard of 6 (also raised from every 4 graves) | Graveyard | Cindermonk | Training Ground | **Soul drain:** a heavy hit that heals itself | Floating ghost. Its hits steal life (wage 80). |
| **Cindermonk** | A Temple of 6 | Temple | Gravewight | Library, Training Ground | **Kindle:** heals hurt creatures around it | Your healer. Ranged (wage 70). |

## Keeping creatures happy
Every creature has a mood. Hover over or tap a creature to see what it thinks.
- **Bed:** it needs a bed in the Den, or it has nowhere to sleep.
- **Food:** hungry creatures go to the Feastery. A starving creature gets angry.
- **Pay:** every 150 seconds is **payday**. Each creature's wage comes out of your gold. Paid creatures cheer up; unpaid ones get very angry.
- **Likes:** having the room it likes (4+ tiles) slowly makes it happier.
- **Can't stand:** standing near the creature it hates makes it unhappy.
- **Temple:** unhappy creatures pray there and cheer up.
- A creature that stays very unhappy leaves through the portal. Drop it in a room it likes or pay it to keep it.

## Heroes
Heroes march out of their fortress's **hero gate** in raids. Raids come on a timer shown in the corner and get bigger and stronger each time. Raiders tunnel straight toward your fire. The fortress also has a garrison that guards the Sun Altar.

| Hero | Health | What it does |
| --- | --- | --- |
| **Lanternbearer** | 75 | Douses your ember as it walks. Throws burning flasks. |
| **Sunblade** | 150 | Sword and shield. Charges at your creatures and shield-bashes to stun them. |
| **Fletcher** | 65 | Archer. Keeps its distance, rolls away and draws a knife up close. |
| **Chantress** | 70 | Heals the heroes around her. |
| **Dawn Paladin** | 1,100 | The fortress's champion. Huge, douses ember and spins in a **whirlwind** when surrounded. |

Heroes on your ember slowly burn, and your creatures fight 25% harder there.

## Prisoners and graves
- A hero beaten on your ember can be **knocked out** instead of killed. Scuttlers drag it to your **Prison**, where it slowly turns to your side and fights for you.
- A hero slain on your ember is buried in your **Graveyard**. Every 4 graves raises a **Gravewight**.

## Spells
Spells cost ember.

| Spell | Ember | What it does | Unlocked by |
| --- | --- | --- | --- |
| **Summon Scuttler** | 60, plus 20 for each Scuttler past 4 | A new digger crawls up onto your ember floor. | Start |
| **Possess** | 20, then 1.5 a second | Take direct control of one of your creatures. It hits 20% harder while you control it. | Start |
| **War Horn** | 40 | Every creature marches to the banner and fights there for 90 seconds. | Start |
| **Ember Lash** | 120 | Strikes heroes in a small area for heavy damage. | Research |
| **Mend** | 100 | Heals your creatures in an area. | Research |
| **Rekindle** | 150 | Instantly re-embers doused floor in an area. | Research |
| **Quicken** | 90 | Creatures in an area move and strike faster for 20 seconds. | Research |

**Possession:** move with WASD or the on-screen joystick, strike or dig with click, Space or the Attack button, and let go with Escape or the back arrow.

## Traps and doors
Place them from a **Workshop** (2 per Workshop tile, more for Great and Grand Workshops).

| Trap | Cost | What it does |
| --- | --- | --- |
| **Flame Vent** | 80 | Scorches heroes who step on it for 35. Recharges every 2.5 seconds. Only burns while its tile has ember. |
| **Ember Mine** | 120 | Bursts once for 120 damage to every hero close by. |
| **Iron Door** | 100 | Your creatures walk through. Heroes have to batter it down. |

## Research
Creatures in the Library earn research points and unlock things in this order: Ember Lash (120), Prison (170), Training Ground (200), Workshop (260), Mend (300), Rekindle (380), Temple (420), Ember Shrine (500), Graveyard (560), Quicken (650), Proving Pit (720). On maps with lava, Stone Bridge (220) comes second. On maps with water, the Wooden Bridge is free.

## The rival keeper
In Skirmish with **Rival keeper** or **Both** as opponents, and on some campaign depths, a computer keeper builds its own dungeon with a teal fire and its own creatures, and sends attacks at you. Put out its fire to win.

The rival plays by your rules. It starts with the same gold, ember and Scuttlers as you, digs out its fire chamber and corridors, mines gold to pay for every room tile, pays its creatures on payday and researches in its Library. It gets no creatures until its Scuttlers claim a portal, it can only build doors and traps once it has a Workshop, and it only gets rooms its creatures need (a Den and Feastery first, then a Library and Treasury, then each room as it is researched). Once its army is big enough it sounds its War Horn on your dungeon. You can claim its portal to cut off its supply of creatures, and it will try to win the portal back.

## Campaign
- 10 depths. Depths 1 to 4 are open caverns, 5 and 6 have water, 7 is a keep surrounded by water, and 8 to 10 are lava fields. Some depths have a rival keeper (3, 5 and 8) or a rival and heroes (6 and 9). Depth 10 is the **Grand Cathedral**.
- Clear a depth by burning its Sun Altar or surviving 4 raids. Your best creatures come with you to the next depth.
- Between depths you choose your next depth and pick a **bargain**.
- **Depth types:** Cavern (standard), Gilded Depth (rich gold, bigger raids), Stronghold (tougher raids and altar, 50% more embershards), Lantern Wastes (raids full of Lanternbearers, heroes burn faster, 25% more embershards), Quiet Depth (slower raids, 25% fewer embershards).
- **Bargains:** Wildfire (claim twice as fast), Gilded Veins (50% more gold), Pyre Ground (heroes burn twice as fast), Thick Hides (20% more health), Cheap Labour (30% lower wages), Lantern Thieves (40 more gold per kill), Hungry Portal (creatures arrive 30% faster), Ember Font (50% more ember), Volatile Gnarls (Gnarls explode when they die), Swift Claws (15% faster creatures), Mason's Pact (rooms 25% cheaper), Scholar's Ink (40% faster research), Hidden Hoard (800 more starting gold), Stoked Fire (500 more fire health).
- **Embershards** you earn buy permanent upgrades: Deep Coffers (more starting gold), Kindled Fire (more fire health), Scuttler Swarm (more starting Scuttlers), Ember Well (more ember), Veteran Pact (carry more creatures between depths), Old Lore (start with spells researched), Portal Lure (creatures arrive faster).

## Multiplayer
Play with a friend, each on your own device. There's nothing to install and no account: one of you hosts, the other types the host's 5-letter code and presses Join. It connects the two browsers directly with [PeerJS](https://peerjs.com/). Both games use the host's Skirmish settings.

- **Versus:** you each have your own keeper, fire, portal, gold, research and creatures on one map, and the heroes raid you both. Each player sees their own dungeon in ember and the other keeper in teal. Put out the other keeper's fire to win. The map is mirrored, so you both get the same start, gold and gems, and the hero fortress sits between you.
- **Co-op:** you share one dungeon, one fire and one pot of gold against the heroes. You each have your own hand.
- **Both players can** dig, build, pick up, slap, cast spells, possess creatures, pause and change the speed. The other player is told when you pause or change the speed.
- **Saving and resuming:** the host's device saves online games apart from the solo save. Choose Multiplayer, then **Resume**, and your friend joins with the new code to carry on. If your friend drops out of versus, the game is kept for Resume. In co-op the host keeps playing alone and can resume with the friend later. The save is deleted when a fire goes out.
- If a page closes or the connection goes quiet for 20 seconds, the other player is told.
- Keep the page open on both devices. If the host's screen turns off, the game pauses.
- Planned: race to the altar, and up to 4 keepers.

## Showcase and Creature viewer
- **Showcase:** pick **All rooms**, a peaceful dungeon with every room built at Grand size and every creature living in it, with no heroes or rival, good for looking at rooms, centerpieces and creatures up close. Or pick **AI duel**: two AI keepers play a whole game against each other (and the heroes) by the same rules as you, filmed with black bars top and bottom. The camera cuts to the fights by itself; drag, pinch or tap the minimap to look around, and it picks up again after a few seconds. The fog shows what either keeper has seen. Only pause, speed, the minimap and the menu are on screen, and watching never touches your saved game.
- **Creature viewer:** spin and zoom every creature and hero model and play each of its animations, including their special moves.

## Options
Volume, music and sound effects; creature models (New or Classic); hero models (New or KayKit); particles (Full or Reduced); control hints; and starting speed (x1, x2, x3). The game also shows your campaign progress.

**Graphics** has a preset and every setting on its own. Changing one setting makes the preset Custom.

| Setting | Choices | High | Ultra | Max (default) |
| --- | --- | --- | --- | --- |
| Resolution | 75%, 100%, Native, Supersample (1.5x native) | 100% | Native | Native |
| Anti-aliasing | Off, MSAA 4x, 4x + SMAA, 8x + SMAA | MSAA 4x | 4x + SMAA | 8x + SMAA |
| Shadows | Off, Key light, + Fire, + Torches | Key light | + Fire | + Torches |
| Shadow detail | High (2048), Ultra (4096), Max (8192) | High | Ultra | Ultra |
| Ambient occlusion | Off, On, High | On | On | High |
| Bloom | Off, Soft, Strong | Soft | Soft | Strong |
| Light haze | Off, On | Off | On | On |
| Surface relief | Off, On | On | On | On |
| Colour grade | Off, On | On | On | On |

**Frame rate** shows frames per second, draw calls and triangles in the top-left corner. If the game runs slowly, try Ultra or High, or lower Shadows and Resolution first: they cost the most.

## Controls
| Control | What it does |
| --- | --- |
| Left click or drag | Dig rock and gold, or take a dig mark off |
| Left click, right click | Lift a creature or keep a hero's or room's details open; drop, slap or put a tool or spell away |
| WASD, arrows, right drag | Move the view |
| Q, E, middle drag; wheel, Z, X | Rotate; zoom (right in, the view drops low) |
| V | Sell (also the coin beside the map) |
| G | Gold over time (also a click on your gold) |
| Possessing | Mouse to look, WASD to walk, click to strike, V for the view from behind, Escape to leave |
| Tab, 1 to 9 | Switch tab, pick a card |
| Shift+1 to 0, -, = | Pick a room |
| Alt+1 to 7; Alt+8, 9, 0 | Pick a spell; pick a trap |
| K, C, I | Creature list, next creature that needs you, keep details open |
| F2 to F4 (Shift to save) | Saved views |
| Space, period, F, L, M | Pause, speed, go to your fire, log, mute |
| While possessing | WASD to move, click or Space to strike, Escape to let go |

Every letter, Shift and Alt key can be changed in Options > Controls.

## Loading
A loading screen covers the first visit and every new or loaded game (not online ones). The game stays paused until every model and texture is in, every material is built and everything has been drawn once, so nothing has to be built while you play.

## Saving
The game autosaves every 15 seconds and when you leave the page. **Continue** on the main menu picks it up. There are also 12 save slots, which you can name (Save game and Load game in the pause menu, Load game on the main menu).

Starting, loading or leaving a game never throws away the one you were in: the last 5 go to **Earlier games** in the Load game menu. The Showcase and the AI duel don't touch your autosave. Abandoning a campaign run, or losing, still ends that game. Saves are kept in your browser on this PC, separate from the phone version's.

 Online games save separately (see [Multiplayer](#multiplayer)).

## Tech
`index.html`, `engine.js` and `game.js`, plus models in `assets/models/`. Uses [Three.js r187](https://threejs.org/) (MIT), included in `lib/three/` so nothing comes from a CDN, and PeerJS 1.5.4 for multiplayer, loaded only when you open Multiplayer. There is no build step. If the models can't load, the game falls back to its built-in shapes. Sound effects and music are synthesised in the browser.

**Play locally:** model files can't load from `file://`, so serve the folder instead, for example with `python3 -m http.server`, then open `http://localhost:8000`.

**Smoke test:** with the server running on port 8765, run `node tools/test/smoke.js`. On a machine without a graphics card, add `?hold` to the page (`GAME_URL="http://127.0.0.1:8765/index.html?hold"`), which stops drawing so the software renderer doesn't stall the test.

## Credits
- The creature and hero models in `assets/models/creatures/` and `heroes/` are original, made for Emberdeep.
- The room centerpieces, props, traps, doors, bridges and structures in `assets/models/sculta/` are original, made with the [Sculta](https://github.com/wrong-nebula/sculta) modelling engine. Their source scripts are in `tools/sculta/`.
- Dungeon props and the classic character models by Kay Lousberg (KayKit Dungeon Remastered, Adventurers and Skeletons packs), released under CC0.

See `assets/models/LICENSE.md` for details.

## Backups
- `backup/pre-models`: the version from before the models were added.
- `backup/pre-ai-creature-models-2026-12-16`: the version from before the new creature models went in.
