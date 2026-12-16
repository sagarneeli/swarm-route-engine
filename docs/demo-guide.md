# Two-minute demo

Open https://swarm-route-engine.vercel.app. There is nothing to sign in to.

1. **Watch the first run.** Boston starts by itself. The small moving marks are ants, the glowing roads are their trail, and the dashed blue line is the best possible route.
2. **Close a road.** Press **Close one now**. The best route updates at once, and the ants have to find their way again.
3. **Compare old and new trails.** Choose **Road closure** under Trip and let it finish. The Progress tab compares ants that kept their trail with ants that started over.
4. **Plan deliveries.** Choose **10 deliveries**. The result is checked against an exact search. Drag a stop to change the trip.
5. **Check the server.** Press **Check on server** in the Progress tab. The same engine runs again on the server, and the drive times should match exactly.
6. **Ask the copilot.** Open the Copilot tab and choose a question. Press a number in the answer to see the fact behind it.
7. **Change city.** Try Bengaluru, where the ants have their hardest trips.

**Copy link** saves the city, trip, settings and road changes, so anyone who opens it sees the same run.

## Good to know

- The server sleeps when nobody uses it. The first server check or question after a quiet spell can take up to a minute. Everything else works meanwhile.
- You can ask five questions an hour.
- With reduced motion turned on, the ants wait until you press Run.
- If the AI model is unavailable, the copilot shows a "Computed summary" from the same measured results.
