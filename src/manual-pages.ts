// The words of the manual, in the order a new player needs them. HTML only, no behaviour.
//
// Markup the book understands: data-page="id" goes to another page; data-do="x" closes the book and
// shows that thing in the game; data-price="x" is filled with today's price; data-live="x" is filled
// by the game; <kbd> is a key.
import { CARGO, type CargoId } from './cargo';
import { cargoIcon } from './icons';
import { NEGLECT_DAYS } from './towns';
import { MAX_STOPS } from './rolling';
import tour from './pics/tour.jpg?inline';

export interface Page {
  id: string;
  title: string;
  /** One line under the title: what the page answers. */
  sum: string;
  body: string;
  /** Other words someone might search for. */
  also?: string;
  next?: string[];
}
export interface Chapter { name: string; pages: Page[] }

const ic = (c: CargoId): string => `${cargoIcon(c)} ${CARGO[c].name.toLowerCase()}`;
const go = (id: string, text: string): string => `<a href="#" data-page="${id}">${text}</a>`;
const show = (what: string, text: string): string => `<button class="show" data-do="${what}">${text}</button>`;
const tip = (text: string): string => `<p class="tip"><b>Tip</b> ${text}</p>`;
const price = (k: string): string => `<span data-price="${k}"></span>`;
const link = (...parts: string[]): string => `<div class="chain">${parts.join('<i>→</i>')}</div>`;
const place = (name: string): string => `<span class="place">${name}</span>`;
const spot = (n: number, x: number, y: number): string => `<b class="spot" style="left:${x}%;top:${y}%">${n}</b>`;

const rail = (d: string, w = 2): string => `<path d="${d}" stroke="#6d5a3c" stroke-width="${w + 5}" stroke-dasharray="2.5 4" /><path d="${d}" stroke="#2e2a22" stroke-width="${w}"/>`;
const drawing = (h: number, art: string, label: string): string => `<svg class="fig" viewBox="0 0 420 ${h}" role="img" aria-label="${label}"><g fill="none">${art}</g></svg>`;
const note = (x: number, y: number, text: string, anchor = 'middle'): string => `<text x="${x}" y="${y}" text-anchor="${anchor}" fill="#4a3f2a" stroke="none">${text}</text>`;

export const CHAPTERS: Chapter[] = [
  {
    name: 'Start here',
    pages: [
      {
        id: 'first',
        title: 'Your first train',
        sum: 'From an empty map to money coming in, in six steps.',
        also: 'begin tutorial how to play new start quick',
        body: `
          <p>You start with money and a free terminal in your home town, with its platform tracks but no line yet, marked in gold on the map. Join it to another town, put a train on the line, and you are in business.</p>
          <ol class="steps">
            <li><b>Pick a town to reach.</b> Passengers pay by distance, so a good first town is about 50 km away or a little more. Click a town to see its size: a town, city or metropolis sends passengers, a village does not.</li>
            <li><b>Zoom in.</b> Press <kbd>3</kbd>. You can only build at zoom 3 or closer.</li>
            <li><b>Lay the track.</b> Press <kbd>T</kbd>, click the track at either end of your terminal, then click along the way to the other town. The price shows before you click. Right-click to stop.</li>
            <li><b>Build a depot there.</b> Press <kbd>S</kbd> and click your new track in or beside the town.</li>
            <li><b>Buy a train.</b> The depot's window opens by itself. Choose <b>Buy a train here</b>. A passenger coach or two and a mail van are a safe start. Press <b>Buy train</b> at the bottom, then check that both towns are on its list of stops.</li>
            <li><b>Watch it earn.</b> Speed up time with <b>2×</b> or <b>4×</b> at the top. You are paid each time the train unloads.</li>
          </ol>
          ${show('track', 'Start laying track')}
          ${tip('Made a mistake laying track? Before you right-click to finish the line, <kbd>Z</kbd> takes back the last piece for a full refund. After that, use Remove (<kbd>D</kbd>).')}`,
        next: ['screen', 'needs', 'aim'],
      },
      {
        id: 'aim',
        title: 'What am I trying to do?',
        sum: 'Build the richest railroad you can before the last year.',
        also: 'win winning goal goals score end objective finish hall of fame',
        body: `
          <p>Your score is counted in the game's last year:</p>
          <p class="sumline"><b>your net worth</b> + <b>the goals you met</b>, multiplied for a harder level and for each rival you started against</p>
          <p>Buying out every rival wins at once. After the final count you can carry on playing for fun.</p>
          <h3>Goals</h3>
          <p>There are three for every 20 years, such as joining two towns, delivering a lot of one cargo in a year, or having a terminal in a certain city. Each has a last date. Meeting all three of a set earns extra.</p>
          ${show('company', 'See my goals and score')}
          <h3>A sensible order</h3>
          <ol>
            <li>One or two passenger and mail lines between towns, for steady money.</li>
            <li>A freight line from a mine or farm to a plant that wants its cargo.</li>
            <li>A second train to carry what that plant makes. See ${go('chains', 'Cargo chains')}.</li>
            <li>Double track and bigger stations where trains start to queue.</li>
          </ol>`,
        next: ['paid', 'company', 'rivals'],
      },
      {
        id: 'screen',
        title: 'What’s on the screen',
        sum: 'What each part is for.',
        also: 'interface buttons bar layout map tour',
        body: `
          <div class="tour"><img src="${tour}" alt="The game's main screen, with numbers on its parts">${spot(1, 7, 9)}${spot(2, 24, 9)}${spot(3, 48.5, 9)}${spot(4, 72, 9)}${spot(5, 97.7, 70)}${spot(6, 45, 59.7)}${spot(7, 79, 16)}${spot(8, 72, 96.6)}</div>
          <ol class="key">
            <li><b>Your money.</b> Cash on top, net worth below. Point at it for this year's costs.</li>
            <li><b>The date, and how fast time runs.</b> <kbd>Space</kbd> pauses. You can build while paused.</li>
            <li><b>Tools.</b> Look is for clicking things. The others build or remove.</li>
            <li><b>Windows.</b> Lists and reports about your railroad. The ⚠ button appears here when a train needs you.</li>
            <li><b>Zoom.</b> 1 is the whole map, 5 is the closest.</li>
            <li><b>Cargo tags.</b> What each place has, and what it wants. See ${go('needs', 'What does each town need?')}</li>
            <li><b>First steps.</b> Shows what to do next until you have a railroad. The Menu can bring it back.</li>
            <li><b>Hints.</b> What is under the pointer, and what a click will do.</li>
          </ol>`,
        next: ['moving', 'keys'],
      },
      {
        id: 'moving',
        title: 'Moving around the map',
        sum: 'Scroll, zoom, and jump to your trains.',
        also: 'camera pan drag trackpad mouse zoom follow',
        body: `
          <table class="how">
            <tr><th>Move the map</th><td>Two fingers on the trackpad, the mouse wheel, the arrow keys, or drag. With a building tool in hand, drag with the right button.</td></tr>
            <tr><th>Zoom</th><td>Pinch, or <kbd>Ctrl</kbd> and the mouse wheel, or keys <kbd>1</kbd> to <kbd>6</kbd>. Level 6 looks along the land to the horizon and the sky</td></tr>
            <tr><th>Next or previous train</th><td><kbd>]</kbd> and <kbd>[</kbd></td></tr>
            <tr><th>Next or previous station</th><td><kbd>}</kbd> and <kbd>{</kbd></td></tr>
            <tr><th>Look at something</th><td>Press <kbd>Esc</kbd> until you are back in Look mode, then click a town, station, train or industry.</td></tr>
          </table>`,
        next: ['keys'],
      },
    ],
  },
  {
    name: 'Building',
    pages: [
      {
        id: 'track',
        title: 'Laying track',
        sum: 'Draw a line, keep it cheap, keep it fast.',
        also: 'rail bridge tunnel mountain river remove delete undo colour color grade bend refund',
        body: `
          <ol class="steps">
            <li>Press <kbd>T</kbd> and click where the line starts.</li>
            <li>Move the pointer. The planned line and its price follow it.</li>
            <li>Click to build. The line carries on from there, so keep clicking.</li>
            <li>Right-click or press <kbd>Esc</kbd> to stop.</li>
          </ol>
          <h3>What the colours tell you</h3>
          <p><span class="sw" style="background:#8cf29e"></span> Full speed. <span class="sw" style="background:#ffd24a"></span> A bend slows trains. <span class="sw" style="background:#ff9a3a"></span> Trains crawl: a sharp bend or a steep climb.</p>
          <h3>Hills, rivers and mountains</h3>
          <ul>
            <li>Climbing onto hills or mountains halves a train's speed. Going round is often better.</li>
            <li><kbd>U</kbd> switches between going <b>over</b> a mountain (cheaper, steep) and a <b>tunnel</b> (dearer, level).</li>
            <li>Rivers are bridged for you. The price shows before you build.</li>
            <li>If an industry is in the way, it is rebuilt nearby for a fee: ${price('small')} for a small one, ${price('medium')} medium, ${price('large')} large.</li>
          </ul>
          <h3>Taking track up</h3>
          <p>While you are still laying a line, <kbd>Z</kbd> takes back the piece you just laid for a full refund; once you right-click to finish, it is too late. The Remove tool, <kbd>D</kbd>, pulls up any square of your track for 30% of its price. Removing a station asks for a second click, and gives 30% back too.</p>
          <p>Trains can't turn sharper than a right angle on one square, except at a station. The game won't lay a sharper turn in the middle of a line, and where a new branch leaves your track it tells you which trains will be able to turn onto it.</p>
          ${show('track', 'Lay track now')}`,
        next: ['double', 'costs', 'stations'],
      },
      {
        id: 'stations',
        title: 'Stations',
        sum: 'Where to put one, and when to upgrade it.',
        also: 'depot annex terminal platform upgrade build',
        body: `
          <p>Press <kbd>S</kbd> and click your track. Where you click decides what you get:</p>
          <table class="grid">
            <tr><th>In or beside a town</th><td>A <b>depot</b>, ${price('depot')}. It serves the whole town and all its industries, so you need only one a town.</td></tr>
            <tr><th>Beside a mine, farm, camp or well</th><td>An <b>annex</b>, ${price('annex')}. It serves that one place.</td></tr>
          </table>
          <p>Shaded squares show what it will serve. You can build a station before the line reaches it: it brings a short piece of track with it, and <kbd>R</kbd> turns it to face any of four ways before you click. On track already laid it follows the track.</p>
          <h3>Upgrades</h3>
          <p>Click a depot to upgrade it. An upgrade lays all the platform tracks the new level allows, at no extra charge. A line leaving the station carries on from one platform track and the others end at buffer stops: with the Lay track tool, point at the end of a platform track so it lights up, then click, to run the line on from that one. The new track runs straight on from the platform track for a few squares, then eases back to the middle of its squares. Pick the same track at both ends and trains run straight through. A double or triple line carries on from two or three tracks side by side. A trip's bonus is the average of its two ends: +25% with a station at both, half that with a station at only one.</p>
          <table class="grid">
            <tr><th></th><th>Most tracks</th><th>Pay</th><th>Price</th></tr>
            <tr><th>Depot</th><td>2</td><td>normal</td><td>${price('depot')}</td></tr>
            <tr><th>Station</th><td>4</td><td>passengers and mail +25%, quicker loading</td><td>${price('station')}</td></tr>
            <tr><th>Terminal</th><td>6</td><td>passengers +50%, mail +25%, quicker still</td><td>${price('terminal')}</td></tr>
          </table>
          ${tip('Upgrade the towns at the ends of your best passenger line first.')}
          ${show('station', 'Build a station')}`,
        next: ['buy', 'needs', 'double'],
      },
      {
        id: 'double',
        title: 'Double track and crossovers',
        sum: 'How to let trains pass each other.',
        also: 'second track triple junction branch crossover queue platform',
        body: `
          <p>Two trains on one track get in each other's way. A second track lets them run both ways at full speed.</p>
          ${drawing(64, rail('M20 22H400') + rail('M20 44H400') + '<path d="M300 14l14 8-14 8M120 36l-14 8 14 8" stroke="#a8431f" stroke-width="3"/>', 'Two parallel tracks with arrows both ways')}
          <p>Press <kbd>A</kbd>, press on your line, drag along it and let go. Each extra track costs 60% of the first, and you can have up to three. On a station, the same tool adds platform tracks.</p>
          <h3>Crossovers</h3>
          ${drawing(92, rail('M20 30H400') + rail('M20 52H400') + rail('M100 30L150 52') + rail('M250 52C300 52 330 58 400 84') + note(125, 18, 'crossover') + note(318, 88, 'branch'), 'A crossover joining two tracks before a branch')}
          <p>A branch joins only the track on its own side. For trains on the other track to reach it, put a <b>crossover</b> before the junction: with the same tool, click a straight stretch of double track (${price('crossover')}).</p>
          <h3>Where double track ends</h3>
          <p>Single track laid on from the end of a double line carries on just one of the two. Point at the one you want and it lights up.</p>
          ${show('double', 'Double a line')}`,
        next: ['stuck', 'traffic'],
      },
      {
        id: 'costs',
        title: 'What building costs',
        sum: 'Prices for a square of track, about 2.8 km.',
        also: 'price money expensive cheap bridge tunnel',
        body: `
          <p>These are the prices in the game you are playing now. Harder levels charge more.</p>
          <div data-live="prices"></div>
          <ul>
            <li>Diagonal pieces cost 1.4 times as much.</li>
            <li>A second or third track costs 60% of the first.</li>
            <li>Clear land is cheapest. Town land is dear, so run past a town rather than through it.</li>
          </ul>`,
        next: ['track', 'stations'],
      },
    ],
  },
  {
    name: 'Trains',
    pages: [
      {
        id: 'buy',
        title: 'Buying a train',
        sum: 'Pick an engine, cars to match, and at least two stops.',
        also: 'engine locomotive cars wagon shed coach priority new',
        body: `
          <ol class="steps">
            <li>Click one of your stations and choose <b>Buy a train here</b>.</li>
            <li><b>Choose an engine.</b> Each is built for passengers, for freight, or for both. A passenger engine pulls fewer freight cars; a freight engine is slower with passengers.</li>
            <li><b>Add cars.</b> Each car carries one cargo and holds one load, so buy cars for what is waiting.</li>
            <li><b>Set the stops.</b> At least two. See ${go('routes', 'Stops and routes')}.</li>
          </ol>
          <h3>How many cars?</h3>
          <p>Too many cars slow an engine down. A mine or farm makes only a few loads a month (its ${go('needs', 'tag')} says how many), so two or three cars are plenty to begin with.</p>
          <h3>Old engines</h3>
          <p>Engines cost more to keep every year. New ones go on sale through the years, up to 300 km/h, and the paper tells you when. A train's window can change its engine at the next stop. The train list can do that for you once an engine reaches an age you choose.</p>
          ${tip('<b>Buy another like it</b>, in a train’s window, copies its engine, cars and stops.')}
          ${show('buy', 'Buy a train')}`,
        next: ['routes', 'needs', 'paid'],
      },
      {
        id: 'routes',
        title: 'Stops and routes',
        sum: 'Tell a train where to go and when to leave.',
        also: 'wait for full pass through stop order schedule load cars group list',
        body: `
          <p>A train goes round its list of stops for ever, up to ${MAX_STOPS} of them. Click a train to change its list. At each stop, choose one:</p>
          <table class="grid">
            <tr><th>Stop</th><td>Unload, take what is waiting, and leave. Good for passengers and mail.</td></tr>
            <tr><th>Wait for full</th><td>Stay until every car is full. Good at a mine or farm. The train shows about how many days are left.</td></tr>
            <tr><th>Pass through</th><td>Don't stop. Use it to steer a train along a certain line.</td></tr>
          </table>
          <p>You can also set which cars the train leaves each stop with, so one train can take coal out and steel back.</p>
          <h3>Priority</h3>
          <p>When two trains want the same track, the one with higher priority goes first. Give it to your fast passenger trains.</p>
          <h3>Many trains</h3>
          <p><kbd>L</kbd> lists every train, sorted by problems, earnings or age. Give trains a <b>group</b> name, such as Coal line, and you can change the engines or priority of all of them at once.</p>
          ${show('trains', 'See my trains')}`,
        next: ['stuck', 'chains'],
      },
      {
        id: 'stuck',
        title: 'My train is stuck, or losing money',
        sum: 'What the warning means, and how to put it right.',
        also: 'problem warning alert help not moving waiting broken empty no money error triangle',
        body: `
          <div data-live="alerts"></div>
          <h3>What the message means</h3>
          <dl class="fix">
            <dt>“No track to…”</dt><dd>The line has a gap, or was never joined up. Zoom in, follow it to the gap, and lay the missing piece.</dd>
            <dt>“Too sharp a turn on the way to…”</dt><dd>The rails are joined, but somewhere a junction faces the wrong way: the train would have to double back on itself. Zoom in on the junctions along the way. Lay a short curve that joins the two lines the other way round, or put a station on the junction square, where trains can turn round.</dd>
            <dt>“Its track doesn't join the one it needs”</dt><dd>The train is on the wrong side of a double line. Add a ${go('double', 'crossover')} before the junction.</dd>
            <dt>“Nothing here fills its cars”</dt><dd>It is waiting for a cargo this place doesn't make. Change its cars, or change the stop from Wait for full to Stop.</dd>
            <dt>“Waiting for the line to clear”</dt><dd>Too many trains on one track. Add ${go('double', 'double track')}: at a station, each track of the line reaches one platform track.</dd>
            <dt>“Waiting at the points…”</dt><dd>The train has stopped on a double line just before it narrows to one track, or before another line joins, because a train is on the line beyond or on the platform track it is heading for. It goes on as soon as that clears. The other track beside it stays open, so a train coming the other way can pass. A signal post stands at each place a train can wait like this: red while a train is held there, green when the way is clear.</dd>
            <dt>“Waiting for a platform track at…”</dt><dd>Another train is standing on the only platform track this one can reach, or is on its way to it. It sets off when that track clears. To stop the wait, double the line into the station so it reaches a second platform track.</dd>
            <dt>“Lost money last year”</dt><dd>Usually too short a passenger trip, cars running empty, or an old engine. Look at the cargo waiting at its stops.</dd>
            <dt>“Has earned nothing”</dt><dd>Its cars and stops don't match. The place it goes to must <b>want</b> what it carries. See ${go('needs', 'What does each town need?')}</dd>
          </dl>
          ${tip('Click the ⚠ button at the top to go to each train that needs you, worst first.')}`,
        next: ['needs', 'routes', 'double'],
      },
    ],
  },
  {
    name: 'Cargo and money',
    pages: [
      {
        id: 'needs',
        title: 'What does each town need?',
        sum: 'How to read the tags over towns, mines and farms.',
        also: 'icons supply demand cargo tags wants has stock town window supplier source tick',
        body: `
          <div class="tagfig">
            <div class="ctag"><div class="has"><span>${cargoIcon('passengers')}<b>12</b></span><span class="full">${cargoIcon('mail')}<b>16</b></span><span class="idle">${cargoIcon('steel')}<b>5/mo</b></span></div><div class="wants"><span class="met">${cargoIcon('passengers')}</span><span>${cargoIcon('coal')}</span><span>${cargoIcon('food')}</span></div></div>
            <div>
              <p><b>Dark tag: what it has.</b> The number is carloads waiting for you. Gold means the platform is full and more is going to waste. “5/mo” means it makes 5 a month and none of your trains collects there yet.</p>
              <p><b>Light tag: what it wants.</b> Bright means nobody is bringing it. Faded with a green tick means some railroad brought it in the last six months.</p>
            </div>
          </div>
          <p><b>So a good line joins</b> a place with a cargo in its dark tag to a place with the same picture in its light tag.</p>
          <h3>Finding a supplier</h3>
          <p>Click a town. Its window shows what it wants and pays, and yellow markers on the map point to the nearest place for each cargo. Click a marker to go there.</p>
          <h3>Finding a buyer</h3>
          <p>Click a cargo's picture in a town, industry or Goods window. The map then shows only who has that cargo and who wants it, even at zoom 1.</p>
          <h3>The cargoes</h3>
          <p class="cargoes">${(Object.keys(CARGO) as CargoId[]).map((c) => `<span>${cargoIcon(c)} ${CARGO[c].name}</span>`).join('')}</p>
          <p><kbd>K</kbd> or the Cargo button hides the tags and brings them back.</p>`,
        next: ['chains', 'paid', 'growth'],
      },
      {
        id: 'paid',
        title: 'How am I paid?',
        sum: 'Passengers pay for distance and speed. Freight pays for the cargo.',
        also: 'earn income money price market pay freight passengers mail late slow distance bonus goods report',
        body: `
          <p>You are paid when a train unloads at a station that wants the cargo.</p>
          <table class="grid">
            <tr><th>${cargoIcon('passengers')} Passengers and ${cargoIcon('mail')} mail</th><td>Pay by the kilometre, in a straight line between the stations. Fast trips pay more, slow ones less. <b>Go far, go fast.</b></td></tr>
            <tr><th>${cargoIcon('coal')} All freight</th><td>Pays a price for each load, whatever the distance. <b>Short trips are fine</b>, and earn more often.</td></tr>
          </table>
          <h3>What lowers the pay</h3>
          <ul>
            <li><b>Time.</b> It counts from when the cargo appears at the station, not from when it is loaded. Food and livestock spoil soonest.</li>
            <li><b>Too much of one thing.</b> Each load delivered lowers that cargo's price a little. It recovers over a couple of months.</li>
            <li><b>Bad news.</b> A bust or a glut lowers prices for a while. See ${go('news', 'News and patents')}.</li>
          </ul>
          <h3>What raises it</h3>
          <ul>
            <li>Bigger ${go('stations', 'stations')} at both ends, for passengers and mail.</li>
            <li>The first passengers between two towns earn a bonus, once.</li>
          </ul>
          ${tip('Cargo only starts to gather at a station once a train calls there. The first pick-up is always small.')}
          ${show('goods', 'See today’s prices')}`,
        next: ['chains', 'needs', 'company'],
      },
      {
        id: 'chains',
        title: 'Cargo chains',
        sum: 'One cargo becomes another, and you are paid each time.',
        also: 'industry factory mill plant refinery steel coal goods food grain oil fuel wood paper process make',
        body: `
          <p>A plant turns what you bring it into something worth more. It makes nothing until it is fed.</p>
          ${link(place('Coal mine') + ic('coal'), place('Steel mill') + ic('steel'), place('Factory') + ic('goods'), place('Towns'))}
          ${link(place('Grain farm') + ic('grain') + '<em>or</em>' + place('Cattle ranch') + ic('livestock'), place('Food plant') + ic('food'), place('Towns'))}
          ${link(place('Logging camp') + ic('wood'), place('Paper mill') + ic('paper'), place('Cities'))}
          ${link(place('Oil well') + ic('oil'), place('Refinery') + ic('fuel'), place('Cities'))}
          <p>Villages want only food. Towns want food and goods. Cities and metropolises want paper and fuel as well.</p>
          <h3>Setting one up</h3>
          <ol>
            <li>Find a plant and a mine or farm that feeds it. Click the plant's town: the markers point to the nearest one.</li>
            <li>Put an ${go('stations', 'annex')} at the mine and a depot in the plant's town, and join them.</li>
            <li>Run a freight train with the right cars, set to <b>Wait for full</b> at the mine.</li>
            <li>When the plant's town shows its product waiting, add a train to carry that on.</li>
          </ol>`,
        next: ['needs', 'buy', 'industries'],
      },
      {
        id: 'growth',
        title: 'Helping towns grow',
        sum: 'Bigger towns send and want more.',
        also: 'village town city metropolis size grow shrink neglect',
        body: `
          <p>Places come in four sizes. Every carload you deliver helps a town towards the next one.</p>
          <table class="grid" data-live="sizes"></table>
          <p>Mines, farms and plants grow too, from the loads they send or receive.</p>
          <p><b>Don't abandon a place.</b> If a town or industry you served gets no train for ${Math.round(NEGLECT_DAYS / 30)} months it starts to slip back, and after two years it shrinks.</p>`,
        next: ['needs', 'stations'],
      },
      {
        id: 'company',
        title: 'Company, shares and loans',
        sum: 'What you are worth, and quick ways to raise cash.',
        also: 'finance report stock share bond loan borrow cash worth bankrupt',
        body: `
          <p>The Company window, <kbd>C</kbd>, shows your net worth, goals, and the Finance report: what you earned and spent, by kind, this year and last.</p>
          <h3>Short of cash?</h3>
          <ul>
            <li><b>Sell some of your own shares.</b> The price dips, then recovers, and you can buy them back later. Keep enough, or a rival may ${go('rivals', 'buy you out')}. Holding six makes you safe.</li>
            <li><b>Bonds</b> let you borrow $500,000 at a time, if you ticked them when you set up the game.</li>
            <li><b>Sell trains that lose money.</b> The train list can sort them for you.</li>
          </ul>
          ${show('company', 'Open the Company window')}`,
        next: ['rivals', 'aim'],
      },
    ],
  },
  {
    name: 'The wider world',
    pages: [
      {
        id: 'rivals',
        title: 'Rival railroads',
        sum: 'What they do to you, and what you can do to them.',
        also: 'competitor tycoon takeover buy out shares opponent',
        body: `
          <p>Up to three rivals start far away and spread towards you. Their track and trains are tinted in their colour.</p>
          <ul>
            <li>You can't use their track, or build across it.</li>
            <li>A town served by two railroads shares its passengers and mail between them.</li>
            <li>The first railroad to link two towns gets the bonus.</li>
          </ul>
          <h3>Buying one out</h3>
          <p>Buy a rival's shares in the Rivals window, <kbd>R</kbd>. Once the public holds none, you can buy the rest for twice the share price, and its whole railroad is yours.</p>
          <p>Rivals can do the same to you, though not in the first five years. Keep at least six of your own shares and you are safe.</p>
          ${show('rivals', 'See the rivals')}`,
        next: ['company', 'industries'],
      },
      {
        id: 'industries',
        title: 'Owning industries',
        sum: 'Earn a fifth of the pay on every load, whoever hauls it.',
        also: 'buy mine factory auction bid build plant lot',
        body: `
          <p>Click a mine, farm or plant to see its traffic and its price. Its owner gets 20% of the pay for every load it sends or receives, on top of what the train earns.</p>
          <p>If there are rivals, buying one starts an auction. They may also go after one that you serve.</p>
          <h3>Building a new plant</h3>
          <p>Open a town's depot window. A town has room for one plant, a city two and a metropolis four.</p>
          ${tip('The best one to buy is one your own trains keep busy.')}
          ${show('industries', 'See the industries')}`,
        next: ['chains', 'rivals'],
      },
      {
        id: 'news',
        title: 'News and patents',
        sum: 'What the paper means for your railroad.',
        also: 'newspaper boom bust auction invention event',
        body: `
          <p>The paper brings good times and bad, cargo prices that rise or fall, and new engines. Point at a cargo in the Goods report to see what is moving its price.</p>
          <h3>Patents</h3>
          <p>Now and then an invention is put up for auction, such as cheaper bridges or trains that climb faster. The clock stops while you bid. The winner alone has it for ten years; then everyone gets it.</p>
          ${show('news', 'Read the news')}`,
        next: ['paid'],
      },
    ],
  },
  {
    name: 'Settings and saving',
    pages: [
      {
        id: 'saving',
        title: 'Saving your game',
        sum: 'It saves itself, and you can keep your own copies.',
        also: 'save load file autosave another computer continue',
        body: `
          <p>The game saves itself four times a year and when you close it. <b>Continue</b> on the first screen picks it up again.</p>
          <p>In the Menu, <kbd>M</kbd>, you can save under a name, or <b>to a file</b>.</p>
          <ul>
            <li>Named saves live in this browser on this computer. Save to a file to move to another one, or before you clear the browser's data.</li>
            <li>A loaded game starts paused. Press <kbd>Space</kbd>.</li>
          </ul>
          ${show('menu', 'Open the Menu')}`,
      },
      {
        id: 'traffic',
        title: 'Making it easier or harder',
        sum: 'Levels, traffic and the extras.',
        also: 'difficulty level easy medium hard trestles breakdowns heritage bonds sandbox setup extras',
        body: `
          <h3>Traffic, in the Menu at any time</h3>
          <table class="grid">
            <tr><th>Easy</th><td>Trains go round each other, or slowly through each other where they can't.</td></tr>
            <tr><th>Medium</th><td>As Easy, but a train waits about a week for a clear line first.</td></tr>
            <tr><th>Hard</th><td>Trains never pass through each other. Each waits at a station until the line is clear.</td></tr>
          </table>
          <p>Trains never crash. On every setting, double track is quickest.</p>
          <h3>When you start a game</h3>
          <ul>
            <li><b>Level.</b> Five of them, from Fireman to President. Harder ones cost more and pay less, but multiply your score.</li>
            <li><b>Wooden trestles.</b> A third of the price of a stone bridge, but a spring flood can take one, and any train on it. <kbd>B</kbd> switches between them (it does nothing unless this extra is on).</li>
            <li><b>Breakdowns.</b> Trains stop now and then. Add a maintenance shop to a depot to service every train that calls.</li>
            <li><b>Heritage steam.</b> From 1986, passengers pay two and a half times the fare to ride behind a steam engine.</li>
            <li><b>Bonds.</b> Lets you borrow money.</li>
          </ul>`,
        next: ['double', 'aim'],
      },
      {
        id: 'battery',
        title: 'Battery, picture and sound',
        sum: 'Make a laptop last longer, or the picture finer.',
        also: 'power slow fan hot laptop graphics quality volume mute performance',
        body: `
          <p>In the Menu, <b>Light</b> sets the hour of the day. <b>Changing</b> runs from morning through a golden evening to dusk and a short night, when windows and lamps light up; or hold it at one hour. It changes only how the map looks.</p>
          <p>In the Menu, <kbd>M</kbd>, <b>Picture and battery</b> sets how hard the computer works. <b>Cool</b> lasts longest and <b>Fine</b> looks best. <b>Automatic</b> turns to Cool on battery in Chrome and Edge; in other browsers, choose Cool yourself.</p>
          ${tip('Pausing saves the most battery of all.')}
          <p><kbd>V</kbd> turns the sound off and on, and the volume is in the Menu. Zoom in close to hear the engines work.</p>
          ${show('menu', 'Open the Menu')}`,
      },
      {
        id: 'keys',
        title: 'Every key',
        sum: 'You can do everything with the mouse too.',
        also: 'keyboard shortcuts hotkeys controls',
        body: `
          <div class="keys">
            <table><caption>Build</caption>
              <tr><td><kbd>T</kbd></td><td>Lay track</td></tr>
              <tr><td><kbd>A</kbd></td><td>Double track, crossovers</td></tr>
              <tr><td><kbd>S</kbd></td><td>Station</td></tr>
              <tr><td><kbd>D</kbd></td><td>Remove</td></tr>
              <tr><td><kbd>Z</kbd></td><td>Take back the last piece, while laying a line</td></tr>
              <tr><td><kbd>U</kbd></td><td>Over or through mountains</td></tr>
              <tr><td><kbd>B</kbd></td><td>Wooden or stone bridges (with the trestles extra)</td></tr>
              <tr><td><kbd>Esc</kbd></td><td>Stop, close, back to Look</td></tr></table>
            <table><caption>See</caption>
              <tr><td><kbd>K</kbd></td><td>Cargo tags</td></tr>
              <tr><td><kbd>L</kbd></td><td>Trains</td></tr>
              <tr><td><kbd>C</kbd></td><td>Company</td></tr>
              <tr><td><kbd>R</kbd></td><td>Rivals</td></tr>
              <tr><td><kbd>G</kbd></td><td>Goods prices</td></tr>
              <tr><td><kbd>I</kbd></td><td>Industries</td></tr>
              <tr><td><kbd>N</kbd></td><td>News</td></tr>
              <tr><td><kbd>H</kbd></td><td>This manual</td></tr></table>
            <table><caption>Move</caption>
              <tr><td><kbd>Space</kbd></td><td>Pause (or <kbd>P</kbd>)</td></tr>
              <tr><td><kbd>1</kbd> to <kbd>6</kbd></td><td>Zoom (6 is the horizon view)</td></tr>
              <tr><td><kbd>+</kbd> <kbd>−</kbd></td><td>Zoom in, out</td></tr>
              <tr><td>Arrows</td><td>Move the map</td></tr>
              <tr><td><kbd>[</kbd> <kbd>]</kbd></td><td>Previous, next train</td></tr>
              <tr><td><kbd>{</kbd> <kbd>}</kbd></td><td>Previous, next station</td></tr>
              <tr><td><kbd>M</kbd></td><td>Menu</td></tr>
              <tr><td><kbd>V</kbd></td><td>Sound</td></tr></table>
          </div>`,
      },
    ],
  },
];
export const PAGES: Page[] = CHAPTERS.flatMap((c) => c.pages);

/** Things a stuck player asks, in their own words, for the front page. */
export const QUESTIONS: [string, string][] = [
  ['How do I start making money?', 'first'],
  ['What does this town want?', 'needs'],
  ['Why is my train not moving?', 'stuck'],
  ['How do I carry coal, grain or steel?', 'chains'],
  ['Why did that delivery pay so little?', 'paid'],
  ['How do two trains pass each other?', 'double'],
  ['How do I win?', 'aim'],
  ['How do I save?', 'saving'],
];

/** The page that explains each window, for its ? button. */
export const PAGE_FOR: Record<string, string> = {
  station: 'stations', stations: 'stations', buy: 'buy', train: 'routes', list: 'stuck', goods: 'paid', company: 'company',
  competition: 'rivals', menu: 'saving', news: 'news', industry: 'industries', industries: 'industries', town: 'needs', over: 'aim',
};

const plain = (html: string): string => html.replace(/<(svg|button)[\s\S]*?<\/\1>/g, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/\s+/g, ' ').replace(/ ([.,:;?])/g, '$1').trim();
const TEXT = new Map(PAGES.map((p) => [p.id, plain(p.body)]));

export interface Hit { page: Page; line: string }

/** Pages with every word looked for, best first: in the title, then the summary and other names, then the text. */
export function search(q: string): Hit[] {
  const words = q.toLowerCase().split(/[^a-z0-9$%]+/).filter((w) => w && !COMMON.has(w)).map((w) => (w.length > 4 ? w.replace(/(ing|ies|es|s)$/, '') : w));
  if (!words.length) return [];
  const out: { hit: Hit; score: number }[] = [];
  for (const page of PAGES) {
    const text = TEXT.get(page.id)!;
    let score = 0;
    let all = true;
    for (const w of words) {
      const inTitle = page.title.toLowerCase().includes(w);
      const inSum = `${page.sum} ${page.also ?? ''}`.toLowerCase().includes(w);
      const inText = text.toLowerCase().includes(w);
      if (!inTitle && !inSum && !inText) all = false;
      score += inTitle ? 10 : inSum ? 5 : inText ? 1 : 0;
    }
    if (!all) continue;
    // The first paragraph or point it was found in, if there is one.
    const said = [...page.body.matchAll(/<(p|li|dd|td)\b[^>]*>([\s\S]*?)<\/\1>/g)].map((m) => plain(m[2]));
    const line = said.find((s) => s.length > 30 && words.some((w) => s.toLowerCase().includes(w)) && !/^(The cargoes|Passengers Mail)/.test(s)) ?? page.sum;
    out.push({ hit: { page, line: line.length > 150 ? `${line.slice(0, 150).replace(/\s\S*$/, '')}…` : line }, score });
  }
  return out.sort((a, b) => b.score - a.score).map((o) => o.hit);
}
const COMMON = new Set('a an the i my me is are do does did how what why when where to of in on it its and or for with can this that be not'.split(' '));
