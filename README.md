![Puck Around: …and find out.](public/assets/img/og-image.jpg)

# Puck Around

> **…and find out.**

[![Play Puck Around](play-the-game.svg)](https://puck-around.games.trovster.com)
<br>
[Find out more](https://games.trovster.com/dog-and-duffer/puck-around/)

A funny arcade air hockey game, built with three.js. First to seven, against a plastic mallet with googly eyes or somebody else on their own phone, on a proper table or on one that somebody has upholstered. One of the games at the Dog & Duffer, a local English pub: nobody’s any good.

## Controls

| | Touch | Mouse | Keyboard |
| --- | --- | --- | --- |
| Move your mallet | Drag anywhere: it copies your finger | Move the mouse | Arrow keys or W A S D |
| Pause | The button on the centre line | The same | P or Escape |
| Mute | On the opening and pause screens | The same | M |

- **You are blue** (or red, if you joined somebody else's match), at the bottom in portrait and on the right in landscape.
- **Hit it on the move.** The faster your mallet is going, the harder the shot.
- **Don't sit on it.** Leave the puck on your side for seven seconds and it goes to the other side.
- **Easy** has a slower puck, **Medium** has the same opponent at full speed, and **Hard** has a much better one.
- **Crazy mode** adds three round bumpers to each side. They throw the puck back faster than it arrived, so matches are about half as long and anybody might win.
- **There are seven tables:** Ice, Baize, Picnic and Denim, then Pub Carpet, Nan's Curtains and Leopard after two, four and six wins. They only look different. They all play the same.

Your level, table, wins and settings are saved in the browser.

## Two players

Press **Multiplayer**, and scan the code with another phone, tablet or laptop's camera. The match starts as soon as it opens, on the table and mode of whoever showed the code, with the puck at full speed. Whoever showed the code is blue and whoever scanned it is red, on both screens, and each of you is at your own end.

- Pausing pauses both. Either of you can carry on, ask for a rematch, or leave, which ends it for both.
- Wins against people don't unlock tables.
- A code works for one person, and is different every time.
- Use the same Wi-Fi if you can. Some networks for guests, in hotels and cafés for example, keep devices apart, and then it won't connect.
- You both need the internet for the introduction. After that the match goes straight from one device to the other.

## Development

Use Node 24 (`.nvmrc`). Run `npm ci`, then `npm run dev`. `npm test` checks the rules, then has two bots, one casual and one good, play hundreds of matches to check that each level is as hard as it should be. `npm run build` type-checks and builds `dist/`.

Add these to the URL to jump to a view:

- `?level=hard`, `?table=leopard` and `?crazy` choose for you.
- `?wins=6` pretends that you have won six matches.
- `?score=5-4` starts a match at that score, with yours first.
- `?end=7-3` shows the results.
- `?touch` shows the instructions for touch.
- `?stats` shows the frame rate, draw calls and triangles.

To try two players, open the Network address that `npm run dev` prints, not `localhost`, which means nothing to another device. Two windows on one computer work too.

Nothing that you choose this way is saved, and nor are wins with `?wins`, `?score` or `?end`. `window.game` is available in development.

## How it works

- `src/sim/`: the table, the puck and the mallets (`Table.ts`), the computer player (`Rival.ts`), serving, goals and stalling (`Match.ts`), two people on two devices (`Duel.ts`), and what unlocks when (`Surfaces.ts`). It doesn't use three.js, and runs on a fixed 120 Hz step so that tests can replay it exactly. Distances are in table widths.
- `src/view/`: everything you see. `Cloths.ts` paints the seven surfaces, `TableView.ts` builds the table round them, `Pieces.ts` has the puck and mallets, `Effects.ts` the trail, sparks and fluff, `Whip.ts` the tablecloth trick, and `Game.ts` the screens and the loop.
- `src/Link.ts`: the connection between two devices. It is plain WebRTC, so there is no server to run and nothing to install for it. The code holds a random name. The [PeerJS](https://peerjs.com/) project's free public broker passes on one offer and one answer, Cloudflare's STUN server tells each device its own address, and neither sees the match. If the broker ever goes away, change `BROKER` to [your own](https://github.com/peers/peerjs-server).
- The host's match is the real one. The guest plays a copy that moves their mallet at once and guesses the rest, and starts again from the host's news 60 times a second. `tests/duel.test.mjs` plays whole matches over a network that is late, uneven and loses things.
- `src/lines.ts`: every remark.
- `src/Sound.ts`: every sound is synthesised.
- `src/Haptics.ts`: vibration on Android and iPhones, shared with the other games. The patterns are `FEEL` in `src/view/Game.ts`. An iPhone only vibrates when a finger on the screen moves, however slightly, or lifts after a short press.

To tune the feel, change `RULES` in `Table.ts`, and the players in `Rival.ts`. `node tests/bots.mjs 300` prints how often each bot wins and how long matches last. The tests fail if a change makes a level too easy or too hard.

If a device can't keep up, the game draws fewer pixels, then simpler shadows.

## GitHub Pages

The workflow in `.github/workflows/pages.yml` tests, builds and deploys the game on every push to `main`. The build also emits `sw.js`, which stores the whole game so that it plays offline after the first visit (on https or localhost).

## Assets

The table, puck and mallets are built in code. The logo, icons, social card and fabrics are generated by scripts: see [docs/artwork.md](docs/artwork.md). The lettering is [Fraunces](https://github.com/undercasetype/Fraunces) (SIL Open Font License), and [Lean QR](https://github.com/davidje13/lean-qr) (MIT) draws the codes. Licences are in `public/assets/licenses/`.
