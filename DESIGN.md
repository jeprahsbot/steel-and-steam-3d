# Steel & Steam: Design

An original railway-empire strategy game set on the US East Coast from 1830.

**Rulebook (owner's decision, 2026-12-22):** the rules follow the published manual of *Sid Meier's Railroads!* (2006), so the economy and the play are a proven design rather than guesswork. Only the rules are taken. Every name, picture, word of text, engine, scenario goal and rival biography is our own. The look of this version is in §18.

**Feel (owner, 2026-12-22):** arcade fun first, with just enough simulation to make choices matter, walking the line between arcade and simulation the way the 2006 game did. When a rule could go either way, pick the one that is quicker to play and easier to see on the map; avoid spreadsheet depth. Rivals, the stock market and big-network helpers are to be revisited later with this in mind.

**How to read this.** Every rule carries a tag saying where it comes from:
- **[RR]**: the rule as the Railroads! manual describes it.
- **[Owner]**: the owner's own idea, from the design interview of 2026-12-15 (quotes are their words). The four that the manual doesn't have are optional settings (§17).
- **[Ours]**: the manual is silent or gives no figure, so Claude filled it in. The owner can change any of these. All figures live in code and are easy to tune.

**Units (owner's decision, 2026-12-22):** distances are in kilometres and speeds in km/h, everywhere in the game and in this file. The map is drawn in squares of about 2.8 km. Every rule is written per km, not per square, so the balance does not depend on the square size.

Earlier versions of this file (based on the owner's memory of the 1990 game) are superseded where they conflict. A copy of the last one is kept outside the project.

---

## 1. Map and terrain

- The real East Coast: coast, rivers and the Appalachians, with real towns. [Owner]
- Terrain costs more to build on from clear land, through woods and hills, to mountains. Town land is expensive. [RR, figures Ours: per km of track, $720 clear, $1,260 woods, $2,160 hills, $4,500 mountains, $3,600 town; that is $2,000, $3,500, $6,000, $12,500 and $10,000 a square]
- Hills slow trains, more so for old engines; mountains may need tunnels. Rivers need bridges, which are expensive. Wide water needs a very expensive bridge. [RR]
  - Open-water bridge: stone only, $27,000 a km ($75,000 a square), at most about 17 km (6 squares) of open water in a row, and it must reach land. [Owner, 2026-12-22]
- Industries sit where they were historically (coal in Pennsylvania, oil at Titusville and so on). [Ours; the manual places industries at random each game. A "random industries" setting can come later.]
- **Squares** are about 2.8 km across (40 to a degree of latitude), so lines can be planned finely. [Owner, 2026-12-22: "the squares should be smaller"] Buildings keep their size on screen and each covers a 2×2 block of squares, while track and trains are drawn to the square, so several tracks fit beside a station. An industry's ground is a 2×2 block; a station stands on one square of its line. [Owner, 2026-12-22; Ours detail]
- Zoom: five levels from the whole map down to a few squares (the fifth, twice as close as the fourth, added 2026-12-23 at the owner's request). Costs show before you build. [Owner]

## 2. Track

- You lay track from a start point on your own network to an end point, and the price shows before you commit. [RR]
- Track the game won't let you lay: too sharp a curve, too steep a grade, a bad crossing with other track, or not enough cash. [RR]
- While you lay track, it shows the cost, the top speed trains will reach on it, and the grade. Curves and grades lower the top speed, so straight, flat track pays back through faster deliveries. [RR]
- Squares and eight directions stay, so the map keeps its current look. [Ours]
- **Double and triple track:** up to three parallel tracks on a stretch, so trains can pass without stopping. Crossovers let a train switch to a free track. [RR; price Ours: each extra track costs 60% of the first] Stations can hold more (§5). [Owner, 2026-12-22]
- **Industries in the way:** you can run track (or build a station) through an industry by paying to have it rebuilt nearby. The fee shows in the cost before you build. An industry in a town is rebuilt on free squares at the edge of the same town, so the town's depot still serves it. An industry out in the country is rebuilt within about 6 km (2 squares) of where it stood, so it keeps its resource and any annex still reaches it. Town houses never block track. [Owner, 2026-12-22; fee Ours: small $10,000, medium $20,000, large $40,000]
- You can't run trains on another railroad's track. [RR]
- Removing track gives a partial refund. [Ours]

## 3. Bridges and tunnels

- Bridges over rivers and tunnels through hills and mountains are built as needed, with their cost added to the track price. [RR]
- Stone bridges never fail. [RR]
- **Built 2026-12-23** as an extra at game setup: with it off, every bridge is stone and the choice is hidden. From March to May each trestle square has a 3% chance a month of going (about one in eleven a year). A bridge a train has booked holds until it is over, unless the train is on it. [Ours]
- **Setting: wooden trestles** (off by default). When it's on, you can choose a cheap trestle over a river. A flood can wash a trestle out, losing the train on it, and the bridge must be rebuilt. [Owner: "I like the idea of bridges being weak if cheap."]

## 4. Signals and traffic

- Signals are placed automatically at junctions and on both sides of stations. [RR]
- **Priority:** each train is Low, Normal or High priority. Where two trains need the same track, the higher priority goes first. [RR]
- **Traffic setting**, chosen when you start a game: [RR]
  - **Easy:** trains route around each other where they can, and otherwise pass through each other; the lower-priority train is slowed.
  - **Medium:** the same, but trains wait for a while before passing through.
  - **Hard:** trains never pass through each other. A train stuck for too long raises an alert, and you fix it with more track or double track. 
  - **Built 2026-12-23, default Easy [Owner].** On Easy and Medium a train first looks for a clear way round, up to 1.5 times the length of its best line; failing that it books the same track and passes through. Medium waits 6 days first. Where running trains overlap, the lower priority (then the newer train) goes at 40% speed until clear. The setting can be changed at any time in the Menu window (M). [Ours]
- No head-on crashes on any setting. [Owner]
- On Medium and Hard, trains of equal priority take turns: the one that has waited longest goes first. [Ours, 2026-12-23]
- A train is paid for the station it actually reaches: changing its route while it runs applies from its next stop. If a junction does not join the track a train needs, it takes another way, or is flagged with the advice to add a crossover before the junction. [Ours, 2026-12-23]
- A train whose way on from a station on its route leads back the way it came turns round there (0.6 days). Going another way is preferred if it is less than about 8 squares longer. [Ours, 2026-12-23]

## 5. Stations

- **Depot in a town:** serves the whole town. It picks up and delivers passengers and mail (unless the town is a village) and serves every industry in the town. $50,000. [RR] "In the town" means the town's squares plus any industry within about 11 km (4 squares) of them. [Ours]
- A station can go down before the line reaches it: it comes with a short straight piece of track to lay the line to, its cost added. [Owner, 2026-12-22]
- **Annex at an outlying industry** (a mine, farm or well): loads what it produces. Cheaper than a depot, and it can't be upgraded. [RR; price Ours: $25,000] It stands beside the industry, never on it; a click on the industry itself picks the best square beside it. [Ours]
- **Platform tracks:** a station spans every parallel track through it, with platforms and a roof across them, and a train on any of them can stop there. The level sets the most it can take: depot 2, station 4, terminal 6, laid in pairs with an island platform between the two tracks of each pair (one platform for a depot, two for a station, three for a terminal) [Owner, 2026-12-23, replacing 2/3/5]. A new depot comes with one; you lay more beside it, up to the limit. An upgrade lays every platform track its new level allows as part of its price [Owner, 2026-12-25, replacing one more each time] (the home terminal starts with all six). Platform tracks are drawn straight through the station and do not come together: a line leaving the station carries on from one platform track for each track it has (the player picks which by clicking its end with the Lay track tool; the middle by default), and the rest end at buffer stops. The same track picked at both ends makes a through station. A train can still leave by a track other than the one it arrived on (drawn as a hop under the roof) so that no route is ever stuck [Owner, 2027-01-01, replacing tracks that fanned into the line; the hop Ours]. Track leaving a station runs dead straight on from its platform track for two squares, then drifts back to the middle of its squares over the next six (how far Ours); a bend, junction, bridge or crossover on the way ends the drift at once. Trees and houses keep clear of it. A platform track can't be picked if its line would run into open water. Trains wait at the points: when the line is not clear all the way to the next station, a train runs as far as the last points before the trouble (the last square before the line narrows or another line joins) and stops there, status "Waiting at the points…", until the line beyond or the platform track is clear. It only waits where a track beside it stays free for trains the other way (on Easy and Medium also on a single line before a junction). After 6 days on Easy or Medium it goes on through the other train, so two held trains cannot block each other for ever [Owner, 2027-01-02; the limits Ours]. Where there are no points on the way it waits at its station as before. A signal post stands at each such place, red while a train is held there or has the line only that far, green otherwise; the posts only show, they are not set by the player [Owner, 2027-01-02]. Two trains never stand on one platform track: a train does not set off for a platform track that another train is standing on or running to, and waits at its own station (status "Waiting for a platform track at…") until one it can reach is clear. On a double line it takes whichever track leads to a free platform track. To keep two trains from holding each other up for ever, it goes anyway if the train in its way is itself waiting, or after 6 days [Owner, 2027-01-01; the way out Ours]. A station's platforms, platform tracks and building must all stand on dry land: the home terminal is placed where all six fit, and an upgrade is refused where the extra tracks would stand in water [Owner, 2027-01-01]. A station built on open ground can be turned to any of the four track directions before it is placed (R) [Owner, 2026-12-25]; if an industry stands in the way, its rebuilding fee (§2) is added. [Owner, 2026-12-22, replacing the manual's limit of three at any station; how many an upgrade lays Ours]
- **Upgrades** (select the town, then Upgrade): [RR]
  - **Station** (+$100,000): post office (+25% mail pay), restaurant (+25% passenger pay), exchange siding (loading and unloading 25% faster, changing cars 50% faster).
  - **Terminal** (+$150,000): adds a hotel (another +25% passenger pay) and a marshalling yard (another 25% faster loading and unloading, 25% faster changing cars).
- **Home town:** you start with a free terminal in a town of your choice, with its platform tracks only and no line laid: the player decides where to run it [Owner, 2026-12-25, replacing a short stretch of double track]. [RR; choice Ours, default Baltimore] The terminal starts with all six platform tracks laid; any industry in the way is moved for free. [Owner, 2026-12-22]
- **Built 2026-12-23** as an extra: the chance of a breakdown grows with the years since the last service and, less, with age; a breakdown holds the train on the line for 2 to 6 days. A shop costs $50,000 at any depot, station or terminal. [Ours]
- **Setting: breakdowns and maintenance shops** (off by default). When it's on, trains break down more often as they age. A depot can add a maintenance shop, and a train calling there is serviced and becomes reliable again. [Owner]

## 6. Towns

- **Four sizes:** village, town, city and metropolis. [RR]
  - Villages have no passengers or mail.
  - Bigger towns send more passengers and mail, hold more industries and have room to build more.
- Starting sizes follow the 1830 map: New York, Philadelphia, Boston and Baltimore are metropolises; the larger towns are cities; the small places are towns, except the smallest third, which are villages. [Ours]
- Clicking a town shows what it supplies now (passengers and mail, in loads), what it wants, what its industries process, and where on the map each wanted cargo can be found. [RR]
- **Growth:** every carload delivered to a town adds a little to its growth. Past a threshold it moves up a size, adds town squares and sends more. [RR; thresholds Ours: 40 loads to town, 120 to city, 300 to metropolis]
- **Neglect:** a town that receives no carload for a while starts to lose growth. Truly abandoned, it shrinks a size. [RR; Ours: losing growth after 6 months without a delivery, shrinking after 2 years]
- **Stockpiles:** cargo waiting at a town or industry is capped by its size, and anything beyond that is lost. Cargo that was waiting still pays when delivered. [RR; caps Ours]

## 7. Industries and cargo

- **Producers** outside towns (coal mine, logging camp, grain farm, cattle ranch, oil well) make a resource. Their output depends on size: small, medium or large. [RR]
- **Processors** in or beside towns turn one cargo into another. Chains: coal → steel mill → steel; livestock or grain → food plant → food; wood → paper mill → paper; oil → refinery → fuel; steel → factory → goods. [RR structure; our own list of cargos]
- **Consumers** use a cargo up. Towns want food, goods, paper and fuel. A power station burns coal or oil. [RR]
- **Growth:** every carload picked up from a producer, or delivered to a processor, adds to its growth. Enough, and it grows a size. Neglected, it shrinks. [RR; same timings as towns, Ours]
- **Buying an industry** (milestone 4): click it to see its price and Buy. Once rivals exist, buying starts an auction they can bid in. The owner earns a share of the pay for every carload delivered to that industry, whoever hauls it. [RR; Ours: price is 8 times last year's deliveries' value, minimum $100,000; the owner's share is 20%]
  - **Built 2026-12-23:** the owner is paid 20% on top of what the train earns, and for loads a mine or farm sends as well as loads a plant receives. **Price changed:** 8 years of the owner's share at the better of last year's or this year's traffic (not 8 times the full value, which would take 40 years to earn back), at least $100,000 for each size. Any live rival makes it an auction opening at that price. From the fifth year rivals now and then put a busy industry up for auction themselves (3–7% of their turns, by style). Bought industries count toward net worth at what was paid, and pass to the buyer in a takeover. Click an industry on the map, or press I for the list. [Ours]
- **Building an industry:** $500,000, on an empty lot in a town, city or metropolis. Lots: town 1, city 2, metropolis 4. You can't build one that wants something the town already produces. [RR price and rule; lot counts Ours] Built 2026-12-23 in the depot's window; the lots count every industry in the town, and one of each kind. [Ours]
- Industries report: your industries with their size, deliveries, earnings and bonus. [RR]

## 8. Pay

- **Freight** is paid a market price per carload. Supply and demand across the whole map set the price, not the distance. [RR] Every load delivered anywhere lowers that cargo's price a little, and it recovers over time. Processed cargo is worth more than raw, so chains pay best. [RR; figures Ours, as built in milestone 3: 0.5% off a freight price per load, floor 40%, recovering 1/60 of the gap each day; coal and wood $1,800, grain $2,000, livestock and oil $2,400, paper $3,400, steel $3,600, food and fuel $3,800, goods $4,500]
- **Passengers and mail** are paid by distance and speed. [RR; figures Ours: passengers $14.40 and mail $19.80 a load per km, times a speed factor of 0.5 to 1.4]
- **Time counts from when the cargo appears at the station,** so cargo that waits a long time for a train pays less, as does cargo that travels slowly. [RR] Each freight cargo keeps its full price for a set number of days (food 15, livestock 20 … coal 60), then drops to half by four times that. [Ours]
- **Station upgrades** add their bonuses (§5). Patents can add more (§13). [RR]
- **First link bonus:** the first passengers between two towns earn $10,000 plus $180 a km. [Ours, from the 1990 game, kept]
- Each delivery shows its fee briefly on the map. [Owner]
- **Goods report:** today's price of every cargo, a chart of prices over time, and which railroad leads in hauling each cargo. [RR]

## 9. Trains and routes

- **Buying a train** needs track and stations at two places. It opens the route screen, with the newest engine already chosen. You can change the engine there. [RR]
- **Route:** click stations in order, and the train runs through them, then starts again from the top. [RR] Up to 8 stops. [Ours]
- **Cars per stop:** at each stop you set which cars the train should leave with. The train drops cars it no longer needs and picks up new ones. Cars you add at one stop carry on to the later stops until you change them. [RR]
- Wait for a full load at a stop, and pass through without stopping. [Owner; kept from milestone 2]
- Priority Low, Normal or High (§4). [RR]
- The Trains report lists every train with its profit this year and last. [RR]
- Owner's help for big networks (§16) also applies.

## 10. Engines and eras

- New engines arrive over the years, from 1830 steam to modern diesels and electrics. Each era has a few models. [RR, Owner: "a few models per era"]
- **Each engine has:** year available, price, top speed, preferred work (passengers, freight or mixed) and a yearly maintenance cost. [RR]
  - Passenger engines are fastest. Freight engines pull more cars before slowing. Mixed engines sit between. [RR labels; the pulling rules are Ours]
  - **Price and maintenance:** from about $10,000 (maintenance $500 a year) in 1830 to about $90,000 (maintenance $4,500) by the 1950s. The fastest modern engines cost less to maintain than late steam. [RR curve]
  - **Speed:** shown in km/h, rising from about 50 km/h in 1830 to 130 km/h around 1900 and 190 km/h after 1950; later engines faster still. Train movement on the map is scaled so the pay balance holds. [RR curve, converted; Ours scaling]
  - **Ageing:** maintenance rises each year the engine runs. Replace old engines, or pay more to keep them. [RR; Ours: +6% a year of age]
- **Built 2026-12-22:** 26 models from 1830 to 2000: 8 early steam, 8 late steam (one streamlined), 6 diesels from 1936, 4 electrics from 1958. Each model stays on sale 40 years, but the newest of each kind of work stays until replaced. [Ours] Diesels and electrics run without a tender; diesels show light exhaust, electrics none. A headline announces each new model.
- Our roster is original: our own names, wheel arrangements suited to each era, and our own art. Years and figures follow the curve above but are not copied engine by engine. [Ours]
- Cars cost money; each train also pays a running cost of $400 a car each year. [Ours]
- **Built 2026-12-23** as an extra: from 1986 passengers pay 2.5 times the fare behind any steam engine, and late steam (1890 on) is on sale again. [Ours]
- **Setting: heritage tourism** (off by default). After 1986, old steam engines can run heritage lines and earn money from tourists. [Owner]

## 11. Money and the stock market

- Cash, net worth (cash, track, stations, trains, industries and shares together) and annual profit show at all times. Net worth is your score. [RR]
- **Shares:** each railroad has 10 shares; its founder starts with 4. Anyone can buy or sell, one share at a time, while shares are free. [RR]
- **Selling your own shares** raises cash quickly, but lowers your share price and makes you easier to take over. [RR]
- **Share price** rises with profit and net worth, and with the value of other railroads' shares the company holds. Selling pushes it down, and it recovers over time. Events move it too. [RR; formula Ours]
- **Setting: bonds** (off by default). When it's on, you can also borrow by issuing bonds, and the interest rate rises as debt grows. [Owner]
- Finance report: income and costs by kind, this year and last. [RR]
- **Built 2026-12-22 (Company window, key C):** net worth = cash + track and stations at what they cost + trains at resale − bonds − cash raised from selling own shares (so selling a share leaves net worth unchanged). Share price = (net worth + 2 × annual operating profit) ÷ 10, moved −6% by each share sold and +6% by each bought (changed 2026-12-23 from −8% and +5%, which let you make money by trading back and forth), the trade itself being made at the moved price, never more than halved or doubled this way, the effect fading 20% a month. Bonds: $500,000 each at 5%, +1% per bond already out, at most 8, interest monthly; until game setup exists the setting is a tick box in the Company window. [Ours]

## 12. Rivals

- 0 to 3 rival railroads, each run by a historical rail tycoon of the period, with our own portrait, biography and playing style. [RR count; Owner: "named rivals based on the tycoons of the time"]
- Rivals start far away and spread toward you over time. [Owner]
- They race you for towns and industries, bid in auctions and trade shares. [RR]
- **Sharing a town:** cargo waiting in a town goes to whichever railroad's train collects it first. [Ours]
- **Takeover:** a railroad can be bought out only when all 10 of its shares are held by players. The buyout price is twice the share price for each share the buyer doesn't already own. Other shareholders are paid twice the share price for their shares. The buyer takes over the whole network. Being bought out ends your game. [RR]
- You defend yourself by owning your own shares and staying profitable. A warning shows when a rival holds 30% of your shares. [RR defence; Owner warning]
- **Built 2026-12-22 (first version):** two rivals by default (?rivals=0–3 until game setup), from Vanderbilt (Hudson & Great Western), J. Edgar Thomson (Allegheny Trunk Line), Jay Gould (Lakes & Tidewater) and John Murray Forbes (Commonwealth Railway), each starting at the home farthest from the player. Each gets a free home terminal; every 30–70 days it may build a line from its nearest station to a new town 10–60 squares away (big towns first, biased toward the player), on its own track that never joins its other lines, with one passenger train per line; engines older than 25 years are replaced. Nobody may build on another railroad's track. Towns served by several railroads split passengers and mail evenly (replaces "first come" above). Share trading by style (speculator most, cautious least); rivals leave the player's shares alone for 5 years; a rival with 5+ shares takes over when the public holds none and it has the cash. Warning at 30%. Player can buy/sell rival shares and buy a rival out (gets its network, cash and shares). Being bought out ends the game. Added 2026-12-23: rivals bid for patents and industries, and build freight lines from a mine or farm to one of their towns that wants its cargo (one waiting-for-full train a line). [Ours]
- Competition report: every railroad's cash, net worth, annual profit, track length, number of trains, share price and who owns its shares. [RR]

## 13. Patents and events

- **Patents** come up for auction from time to time. The winner has the benefit alone for 10 years, then everyone gets it. [RR] Benefits on offer: [RR effects; our own names, matched to inventions of the time]
  - track 25% cheaper; tunnels 50% cheaper; bridges 50% cheaper;
  - maintenance 50% cheaper;
  - +25% passenger pay; +25% pay for perishable cargo (food, grain, livestock);
  - trains 50% faster on hills; 50% faster through curves; more pulling power for every engine.
- **Events** arrive as newspaper headlines: a new engine, a cargo price rising or falling, share prices moving, and booms and busts in the economy. An event log keeps past headlines. [RR]
- **Built 2026-12-23:** 18 patents from 1832 to 1991 in nine kinds (each kind comes up twice; the later invention adds to the earlier one, which by then is usually free to all). One comes to auction every 1.5 to 3.5 years, opening at about 2% of the richest railroad's net worth. Rivals bid up to about 3–7% of their own worth by style, never more than 60% of their cash. The clock stops during an auction. Inventions more than 25 years old at the start are free to all. The headlines appear in our own newspaper, The Tidewater Courier; the News window (N) keeps the last 200. Booms (+20% on everything trains carry) and busts (−20%) follow 16 real good times and panics from 1837 to 2008 and last one to two years; every 8 to 20 months one cargo's price moves by +25–50% or −20–30% for about a year, or one railroad's shares jump or drop 15%. News can be switched off at setup. [Ours]
- With the trestle setting on, floods can wash out trestles (§3). [Owner]

## 14. Winning, scoring and modes

- **Monopoly:** buy out every rival and you win. [RR]
- **End date:** otherwise, at the end year the highest score wins: net worth plus objective bonuses. [RR]
- **Objectives:** each era has goals to meet by a date, such as linking named cities, upgrading their stations to terminals, or hauling a number of loads between two cities. Meeting one adds a bonus; meeting all of an era's adds a bigger one; meeting every era's adds a bigger one still. They can be switched off. Our own goals. [RR]
- **Final score** is the score times a difficulty modifier based on level and number of rivals. A hall of fame keeps the best scores, and the end screen gives you a title from your score. [RR; title Owner, "retirement"]
- **Built 2026-12-23:** three goals for every 20 years (join your home to a named town; deliver so many loads of a cargo in one year; depots in so many towns, a terminal in a town, or help a town grow into a metropolis). Each is worth $250,000 of score in the first era and that much more in each later one; all three of an era $500,000 more; every goal of the game $750,000 an era more. Goals can be met early. Final score = (net worth + goals) × (level 1, 1.5, 2, 3 or 4, + 0.1 for each rival). Nine titles, from Track Walker to Railroad King of the Atlantic. Hall of fame: the ten best on this computer. Buying out every rival ends the game at once; either way you can play on, unscored. [Ours]
- **Sandbox** (the manual's "model railroad" mode): no money, no rivals, no events and no end; any engine and any cars. [RR, Owner "sandbox"]

## 15. Difficulty and game setup

- **Five levels,** from easiest to hardest. Costs (track, stations, trains) go from ×1 to ×2 and earnings from ×1 to ×0.5 across them, with starting cash lower at harder levels. [RR; starting cash Ours: $1,000,000 at the easiest]
  - **Built 2026-12-23:** Fireman (cost ×1, pay ×1, $1,000,000), Engineer (×1.25, ×0.875, $900,000), Conductor (×1.5, ×0.75, $800,000), Superintendent (×1.75, ×0.625, $700,000), President (×2, ×0.5, $600,000). They apply to the player only; rivals always pay and earn standard rates. Running costs are not scaled. [Ours]
  - Title screen (Continue, Quick start, New game, Load, Hall of fame) and a setup form with a map to pick the home town from. Start years 1830, 1860, 1890, 1920, 1950 or 1980, lasting 20, 40, 60 or 100 years. [Ours] The form also has the extras of §17: bonds, wooden trestles, breakdowns, heritage steam; manual signals are not built.
- **New game setup:** level (or sandbox), start and end year, number of rivals, home town, traffic setting (§4), objectives on or off, and the optional settings (§17). [RR, plus Owner settings]
- Save and load, plus automatic saves. [RR] **Built 2026-12-23:** the Menu window (M) saves by name in the browser on this computer (up to 12), or to a file you can copy to another computer and load there. The game saves itself every quarter and when the page closes, in three rotating autosaves (one per game year). Loading reloads the page and starts paused. [Ours]

## 16. Help with big networks [Owner]

Built 2026-12-22 (first batch, waiting for the owner's playtest): the ⚠ alerts button (broken route, stuck 20+ days, lost money last year, nothing earned in 120 days) that jumps to each train in turn; train list sorting (problems, best and worst earners, oldest, number); "Buy another like it" in a train's window; keys [ ] and { } to step through trains and stations. Also: while laying track, the planned line is coloured by the top speed trains will reach (green full, yellow a gentle bend, orange a sharp bend or steep grade) and the status line says how far it drops. [Ours] **Built 2026-12-23 (second batch):** train groups (a name you give in the train window; the list filters by it and gives the whole group new engines or a priority); engine replacement at the next stop, for one train, a group, or by itself once engines are 15 to 30 years old (off by default, keeps $200,000 in hand); the old engine is traded in at half its price and the train keeps its number, cars, cargo and route; a Stations tab listing where cargo piles up or no trains call. The "best" engine is the fastest on sale for the train's cars. [Ours]


"It getting too hard to manage when the game scaled too much... too many moving parts... so would be good to have help to manage a large network later in the game."
- The train list sorts and filters by profit, age, route and status.
- Alerts for trains that are idle, losing money, stuck or old, each with a jump-to button.
- Copy a route to new trains in one click.
- Optional automatic replacement of old engines with the best current model.
- A station report showing cargo waiting, supply and demand.
- Train groups (e.g. "Coal line") you can change all at once.
- Keys to jump through your trains and stations one by one. [RR]

## 17. Optional settings [Owner, 2026-12-22]

Off by default, so the standard game plays to the rulebook. Turn them on at game setup.
1. **Wooden trestles and washouts** (§3).
2. **Bonds** (§11).
3. **Breakdowns and maintenance shops** (§5).
4. **Heritage tourism after 1986** (§10).
5. **Manual signals**, for players who want the challenge. [Owner, from the first interview; low priority]

---

## 18. The 3D look [Owner, 2026-12-23: "redoes the game with better graphics"]

The rules above are untouched. What follows is drawing and interface only.

- **Real 3D**, built with Three.js, in place of flat isometric pictures: real height, one sun with real shadows, a camera that tilts lower as you zoom in. Every model and texture is made in code. [Ours]
- **Zoom:** the same five levels; the lowest shows the whole map. The camera always looks from the south-east and cannot be turned. [Ours]
- **Land:** hills and mountains have real relief and lines run on smoothed ground. A tunnel always gets a hill over it. Relief is for the eye only: grades and costs still go by terrain type. [Ours]
- **Track and trains** follow smooth curves through the same squares. Platform tracks stay straight through a station and come together over the next square, where that is plain straight line. Where another line crosses a station's square, the platforms are cut to let it through and the building stands back. [Ours]
- **Eras:** town buildings, streets, signals and people change at 1870, 1900, 1925 and 1960; streets are paved from about 1905 to 1930. [Ours]
- **Town plots** with a corner in the water stay empty, and no towers stand between the viewer and a station. [Ours]
- **Interface:** locomotive livery, bottle green lined in gold. The zoom buttons are at the right of the map. The top bar shows net worth and this year's earnings; running costs and building show when you point at it. [Ours]
- **Engine shed:** a new train is chosen in a 3D shed with every engine on sale side by side, above a picture of the train as you make it up. [Ours]
- **Picture and battery** [Owner, 2026-12-23: play "without it chewing through battery when not plugged in"; details Ours, after the pirates game's build 17]: a setting in the Menu. Cool draws at most 30 frames a second, 20 while trains just run; Balanced 60 and 30; Fine 60 always. Cool and Balanced are also a little softer. Automatic, the usual one, is Balanced when plugged in and Cool on battery, where the browser can tell (Chrome and Edge; elsewhere it is Balanced). With the clock stopped, or behind the title screen or an auction, one frame a second is drawn, and the water stands still. The game's clock keeps the same time on every setting.
- **Cargo tags** [Owner, 2026-12-24: "each town and industry had icons above it showing how much stock of what it had and what it demanded"; after the manual's City Details, details and icons Ours]: over every town, mine and farm, and over each plant from zoom 4. A dark plate shows what the place has: carloads waiting at your stations, gold when full, or its output a month where no train of yours calls. A light plate shows what it wants; a cargo that any railroad brought in the last 180 days is faded with a tick. K or the Cargo button hides them. Tags never take a click meant for a train or station.
- **Town window** [RR, §6]: click a town for what it has, wants and pays, its growth and its industries. While it is open, markers point to the nearest maker of each freight cargo it wants, with the distance; click one to go there. [Look Ours]
- **One cargo on the map:** click a cargo's picture in a town, industry or Goods window to show only who has it and who wants it, at any zoom. [Ours]
- **Manual** [Owner, 2026-12-24: all of it in the game, easy to find your way round for a new player; form and words Ours]: H, Help, or How to play on the first screen. It opens on questions a new player asks, with contents and a search beside them; the ? on each window and "Show me how" on the First steps card open the page they are about. Prices and town sizes are read from the rules, and the page on stuck trains lists the player's own. The game waits while it is open. It replaces the old help list.
- **Saves** are kept apart from the 2D game's, which are listed and can be opened but are never changed. [Ours]

## Milestones

Approved order on 2026-12-15, re-planned on 2026-12-22 around the rulebook. One milestone at a time, with a stop for the owner's playtest after each.

1. **Map** (done, playtested): terrain, track laying with costs, bridges, tunnels.
2. **Trains** (done; its playtest is overtaken by 3b): stations, buying trains, routes, automatic signals.
3. **Economy** (done 2026-12-22): cargo, industries, market pay, processing, growth.
   - **3b. Towns and stations to the rulebook** (built 2026-12-22, waiting for the owner's playtest): depots and annexes instead of catchment squares; station and terminal upgrades with their bonuses; free home terminal; four town sizes with growth, neglect and stockpile caps; cargo ageing from when it appears; cars per stop on routes; up to 8 stops; priority; engines with preferred work, real mph and maintenance that rises with age; Goods report.
     - Built as specified, with these calls of Claude's: towns send passengers and mail a month (town 2 and 0.6, city 5 and 1.5, metropolis 10 and 3); villages want food, towns also passengers, mail and goods, cities and metropolises also paper and fuel; stockpile caps 8/8/16/24 for towns and 8 per industry size; industries grow at 30 and 80 loads; past the cap the oldest cargo is given up; a station bonus counts as the average of the two ends; neglect applies only to places a train has served; the 16 villages of 1830 are Atlantic City, Altoona, Akron, Scranton, Youngstown, Morgantown, Plattsburgh, Rutland, Ithaca, Elmira, Binghamton, Salisbury, Williamsport, Watertown, Durham and Roanoke; the engine roster runs to 1872 for now (8 engines, $10,000 to $48,000, 20 to 65 mph); loading takes 1.6 days at a depot, plus 0.8 when changing cars.
     - Balance in tests: a Lark with a coach and a mail van between two towns 10 old tiles (about 55 km) apart earns about $39,000 a year; a Yeoman with four cars between two cities 25 old tiles (about 140 km) apart about $146,000 (about $200,000 with terminals at both ends); a Shire with four coal cars from a mine to a mill 10 old tiles (about 55 km) away about $76,000. Running costs are $1,300 to $3,600 a year.
     - Owner's playtest notes (2026-12-22), done: 1× is half as fast as before (2 seconds a game day, about 12 minutes a game year); a depot or annex can be built before the track and comes with a 3-tile straight piece (cheapest of the four directions with no bridge, tunnel or steep climb), its cost added to the station's; two fingers on a trackpad scroll the map in any tool and a pinch zooms; Space pauses; trains are hidden under the roof of a station or terminal (a depot has none); each stop is Stop, Wait for full or Pass through, with a line saying what it does; the station window shows the three levels with their prices and services at the top, with the upgrade button. (Platform tracks per level came later: see 3d.)
     - The wooden-bridge choice still shows on the track tool; it becomes the optional trestles setting with game setup (milestone 6).
   - **3c. Finer squares and kilometres** (owner's decision 2026-12-22; built 2026-12-22, waiting for the owner's playtest): the map redrawn in squares of about 2.8 km (four for every old one); every rule restated per km and every speed in km/h, so the same real distance costs and pays the same as before; squares are drawn half as wide on screen (32 px at zoom 3), while buildings, trees and industries keep the size they had, each filling a 2×2 block; track and trains shrink with the square, so parallel tracks sit close together like a yard; an industry's ground is a 2×2 block that track must go round; where track or a station breaks a block up, each free square gets smaller scenery of its own; spacing and reach rules kept in km. [Owner, 2026-12-22, after seeing tracks a whole house apart] Engines in km/h: Lark 50, Shire 30, Drover 65, Bulwark 50, Yeoman 80, Courier 95, Hauler 70, Consul 105. [Ours conversions]
     - Built with: a train covers 0.1728 km a game day for each km/h; river bridges stay one square at the old prices (a crossing costs what it did); passengers and mail are paid for at least 5 km; depots within 2 squares of town land, annexes within 4 squares of their industry, stations at least 6 squares apart. Balance check, same real distances as 3b: two towns 55 km apart about $38,000 a year, two cities 140 km apart about $146,000 ($200,000 with terminals), coal over 110 km about $42,000.
     - At 1× a game year still takes about 12 minutes, and each zoom level shows the same stretch of country as in 3b, so trains cross the screen at the 3b pace.
     - Fixed on the way: the home terminal's starting track was never drawn at the start of a game (it was there, and trains could use it).
   - **3d. Track to the rulebook** (built 2026-12-22): double and triple track, crossovers; stations spanning their platform tracks (up to depot 2, station 3, terminal 5), upgrades laying one more, the home terminal starting with five; industries rebuilt out of the way for a fee.
     - Parallel tracks share the squares of their line, drawn about a third of a square apart, so a three-track main line through a town takes no more houses than one track [Owner, 2026-12-22, after seeing six separate lines wipe out Baltimore]. The Double track tool (A) drags along a line to add a track on each square (60% of the first track's price); a click on a straight stretch of double track puts in a crossover ($5,000) [Ours]. A junction is always single track [Ours]. **Changed 2026-12-23 at the owner's request:** a branch off a straight stretch of double or triple track keeps the line's tracks and joins only the outermost track on the branch's own side; trains on the other track reach it through a crossover or by choosing that track at a station. A junction on a bend is still single track. [Owner, rule Ours] Likewise single track laid on from the end of double track carries on only the track on its side (straight ahead, the one nearer the viewer); the others end at buffer stops, and doubling the new stretch later joins them up. [Owner 2026-12-23, rule Ours] **Updated later on 2026-12-23:** at the end of a double line the player picks the track by pointing at it, and it is the one that carries on; the track a line will join is lit in blue while you lay it [Owner: "a visual indicator as to which track"]. Z takes up the last piece laid on the current line for a full refund, unless a train has booked it or an industry was moved for it. [Ours]
     - Signals book one track of each square, so trains on double track pass each other in either direction. A train keeps to its track except where the count changes (the tracks fan in and out), at a crossover, or in a station, where it takes a free platform if there is one (trains may still share a platform, so stations never gridlock). [Ours]
     - A station is drawn across all its platform tracks, with the building beyond the far track, platforms between the tracks and the roof over them all; no houses or trees stand on that ground, and an industry there is rebuilt for its fee. An annex takes up to 2 tracks. [Ours]
     - Industries in the way are rebuilt on the nearest free 2×2 block that keeps them in reach of their town, or within 2 squares out in the country; if there is no room, the track can't go there. [Owner rule; search Ours]
     - Moved to a later milestone: the top speed shown while laying track, and the traffic setting (Easy, Medium, Hard). Today's rules are Hard: trains never pass through each other.
4. **Finance and industries:** net worth, shares (buy and sell your own), share price, Finance report, buying and building industries (fixed price until rivals arrive), bonds setting.
5. **Rivals and history:** rival railroads with their tycoons, Competition report, auctions, takeovers, patents, events and headlines, the full engine roster to the present day, heritage tourism and breakdown settings.
6. **Game shell:** new game setup, five difficulty levels, sandbox mode, objectives, victory, scoring and hall of fame, save and load, sound.
