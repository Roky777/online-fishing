# Sparky’s Fishing Battle

Run `npm install` and `npm start` from this folder. Open **http://localhost:8765** on the host computer. The game includes its own pond art and pilot sprites. The Sound button controls water, cast, reel and catch effects.

Choose **Play Online** to enter the queue. When another player joins, the countdown starts automatically. **Create Room** is available for friend invites. In a friend room, both players tap Ready. Hold the lake or **Hold** button to sweep the hook. Slide to fine-tune the angle. Release to cast. On a keyboard, use the left and right arrows to aim and Space to cast.

**Practice** runs a local duel against a CPU. In each 45-second round, collect the missing letters in any order. A normal catch earns 10 points and a gold fish earns 20. Finish a word for 15 extra points and start it again. A cast that only touches duplicate or unrelated letters costs 5 points.

Your hook comes back automatically and collects up to three letters on the way down and back up. Tap **Pull!** to turn the hook around sooner. A double catch earns 5 extra points and a triple earns 10 extra points. The highest score wins the round. If tied, the next correct catch wins. Win two rounds to take the match.

Devices on the same Wi-Fi can open **http://HOST-IP:8765** using the host computer’s local network address. Devices on different networks should both open the same public HTTPS link.

The server controls the fish, arrival order, letters and score. A brief disconnect freezes the match and keeps the seat available for 30 seconds. Use the same browser tab to reconnect. Matches and room codes live in server memory and expire when the server stops.

## GitHub Pages and online play

Pages serves the browser game. A single running Node server handles the queue and matches.

1. Deploy this repository as a Node web service. The included Render Blueprint uses `npm ci` and `npm start`. For other hosts, set `PAGES_ORIGIN=https://roky777.github.io` and enable WebSocket upgrades. Use one instance because rooms live in memory.
2. In `index.html`, set the `match-server` meta tag to the deployed secure WebSocket URL, for example `<meta name="match-server" content="wss://YOUR-SERVICE.onrender.com/match">`. Commit the change to main. Leave the value blank for local play or when sharing the Node server's own HTTPS address.
3. In GitHub Settings → Pages, select **Deploy from a branch**, **main**, **/ (root)**. Share https://roky777.github.io/online-fishing/ after deployment.

The Node server also serves the complete game at its own root URL. You can share that address directly with no Pages configuration. Free hosting may take time to wake up after inactivity.
