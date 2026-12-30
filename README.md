# Sparky’s Fishing Battle

Run `npm install` and `npm start` from this folder. Open **http://localhost:8765** on the host computer. The game includes its own pond art and pilot sprites. The Sound button controls water, cast, reel and catch effects.

Choose **Play** to enter the queue. When another player joins, the countdown starts automatically. **Create Room** is available for friend invites. In a friend room, both players tap Ready. Hold the lake or **Hold** button to sweep the hook. Slide to fine-tune the angle. Release to cast. On a keyboard, use the left and right arrows to aim and Space to cast.

If no player connects within six seconds, Play starts a local duel against a CPU. Both players aim at the orange fish carrying the match letter. Hooking either unmarked fish, the octopus or the jellyfish gives the rival a point. A simultaneous foul earns no points. First to three points wins.

Both boats get a synchronized 3–2–1 countdown before each exchange. Aim during the countdown, then release after GO to cast. Bystanders vary their starting positions, speeds, depths and turns each exchange. Your hook comes back automatically. Tap **Pull back** to abandon a cast sooner. A direct hook collision knocks both hooks away. Crossing lines briefly tangles them. Either collision lets a hooked fish escape before it reaches the boat.

When the crowned fish bites, press **Reel!** as the marker crosses the gold section. This pulls the fish toward your boat faster, shortening the rival's chance to knock it free. Timing it early or late makes the line slip. Skip the timed pull to let the reel bring the fish in steadily. The point counts once the fish lands in the boat.

Each player gets one attack per point. Tap **Gust** during a rival's cast or **Tornado** when they hook the crowned fish. A hit knocks their hook back and prevents a new cast for 0.9 seconds. The fish stays in play. Tap **Pull back** before the gust hits or land a gold **Reel!** to protect a hooked fish. Both boats slow down during the windup.

Devices on the same Wi-Fi can open **http://HOST-IP:8765** using the host computer’s local network address. Devices on different networks should both open the same public HTTPS link.

The server controls the fish, arrival order, letters and score. A brief disconnect freezes the match and keeps the seat available for 30 seconds. Use the same browser tab to reconnect. Matches and room codes live in server memory and expire when the server stops.

## GitHub Pages and online play

Pages serves the browser game. A single running Node server handles the queue and matches.

1. Deploy this repository as a Node web service. The included Render Blueprint uses `npm ci` and `npm start`. For other hosts, set `PAGES_ORIGIN=https://roky777.github.io` and enable WebSocket upgrades. Use one instance because rooms live in memory.
2. In `index.html`, set the `match-server` meta tag to the deployed secure WebSocket URL, for example `<meta name="match-server" content="wss://YOUR-SERVICE.onrender.com/match">`. Commit the change to main. Leave the value blank for local play or when sharing the Node server's own HTTPS address.
3. In GitHub Settings → Pages, select **Deploy from a branch**, **main**, **/ (root)**. Share https://roky777.github.io/online-fishing/ after deployment.

The Node server also serves the complete game at its own root URL. You can share that address directly with no Pages configuration. Free hosting may take time to wake up after inactivity.
