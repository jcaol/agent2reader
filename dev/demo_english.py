"""The English demo KB: what somebody curious might collect in a year, in eight subjects.

Used by demo_folder.py (`--notes english`). Everything is written for this demo: no real people,
products or sites. The first concepts of a subject are its hubs, so its cluster on the map is
named after one of them.

A concept is `Name | definition`. An article is `Title | concepts it links to | first paragraph`.
"""

import random

from demo_files import bars_png, page_pdf

AREAS = {
    "caching": {
        "tags": ["databases", "performance", "operations"],
        "ghosts": ["Cache Warming", "Probabilistic Early Expiry", "Write Amplification"],
        "concepts": """
Caching | Keeping a copy of an expensive result close to where it is needed.
Cache Invalidation | Deciding when a stored copy is no longer true and has to go.
Hash Slots | A fixed number of buckets that keys are mapped to, so that data can move between nodes.
Replication | Keeping the same data on several machines, so that one of them can fail.
Consistency | What a reader may assume about how recent the data is.
Time to Live | An expiry time attached to a stored copy when it is written.
Eviction Policy | The rule that picks what to drop when memory is full.
Cache Stampede | Many requests rebuilding the same expired entry at the same moment.
Write-Through Cache | Writes go to the cache and the database together, before the caller hears back.
Write-Behind Cache | Writes land in the cache first and reach the database a little later.
Sharding | Splitting one data set over several machines by key.
Hot Key | A single key that receives far more traffic than its neighbours.
Quorum | The number of copies that must agree before a read or a write counts.
Backpressure | A slow consumer telling a fast producer to wait.
Rate Limiting | Capping how often one caller may ask, so that the others still get a turn.
Idempotency | Doing the same thing twice has the same effect as doing it once.
Circuit Breaker | Stop calling a failing service for a while, instead of making things worse.
Tail Latency | The slowest one percent of requests, which is what people remember.
Load Shedding | Refusing some work early to keep the rest fast.
Bloom Filter | A small structure that says "certainly not here" or "perhaps here".
Snapshot | The state of the data at one moment, taken without stopping writes.
Failover | Handing the work to a standby when the main machine is gone.
Connection Pool | A few open connections, shared by everybody.
Read Replica | A copy that only answers questions.
Compaction | Rewriting files so that deleted data really goes away.
Index Design | Paying at write time to be quick at read time.
Runbook | What to do at three in the morning, written at three in the afternoon.
""",
        "articles": """
How hash slots keep a cluster balanced | Hash Slots; Sharding; Hot Key; Failover | A cluster that divides its keys over a fixed number of slots can grow by moving slots, not by rehashing everything. The slot count never changes; only the answer to "who owns this slot" does.
Invalidate by event, expire by accident | Cache Invalidation; Time to Live; Consistency; Write-Through Cache | A short expiry time hides invalidation bugs until traffic grows. The rule that held up best: change the copy when the source changes, and keep the expiry only as a safety net.
What a cache stampede looks like from the outside | Cache Stampede; Hot Key; Time to Live; Backpressure | One popular entry expired and four hundred requests rebuilt it together. The graphs showed a database problem; the cause was a single line that set the same expiry for every key.
Choosing an eviction policy by looking at the misses | Eviction Policy; Caching; Bloom Filter | Least recently used is a good default until a nightly job reads everything once and throws the useful entries out. Logging what was evicted and asked for again within a minute settled the question.
Read your own writes, cheaply | Consistency; Replication; Quorum | Most people do not need strong consistency, but everyone expects to see the comment they have just posted. Sending a writer to the main copy for a few seconds is enough.
Retries need a budget | Idempotency; Circuit Breaker; Rate Limiting; Tail Latency | Three retries at three layers turn one failure into twenty-seven requests. A retry budget per service, instead of a count per call, kept a small outage small.
The one percent that everyone notices | Tail Latency; Load Shedding; Caching; Hot Key | A page that makes forty calls meets the slowest one percent on every third visit. Averages looked healthy all year.
Failover drills on a quiet Tuesday | Failover; Replication; Snapshot; Quorum | We switched off the main node on purpose once a month. The third drill was boring, which was the point: the runbook had shrunk to four lines.
Write-behind is a promise you may have to break | Write-Behind Cache; Consistency; Snapshot; Backpressure | Delayed writes made the import nine times faster and lost eleven seconds of data in the first crash. Both numbers belong in the design document.
Shed load before the queue does it for you | Load Shedding; Backpressure; Rate Limiting; Circuit Breaker | A queue that is always full serves everybody late. Refusing the cheapest requests to repeat kept the checkout under half a second.
A cache in front of a language model | Caching; Prompt Caching; Cache Invalidation; Embeddings | Two questions are rarely the same string but often the same question. Matching on meaning saves calls, and needs a much stricter idea of when an old answer is wrong.
What to put on the cache dashboard | Caching; Eviction Policy; Tail Latency; Hot Key | Hit rate alone says little. Evictions, the age of what is served and the cost of a miss explained every incident of the past year.
""",
    },
    "agents": {
        "tags": ["ai-tools", "search", "workflow"],
        "ghosts": ["Answer Evaluation Set", "Query Rewriting", "Long-Context Models"],
        "concepts": """
Retrieval | Finding the few passages that help with this question, before a model answers it.
Agent Memory | What an assistant keeps between sessions, and what it should forget.
Embeddings | Text turned into numbers, so that similar meanings sit close together.
Reranking | A second, slower look at the first search results, to put the best on top.
Knowledge Compiler | A program that turns raw sources into linked, readable pages.
Prompt Caching | Reusing the work a model did on the unchanged start of a prompt.
Tool Use | A model asking the surrounding program to do something and reading the result.
Context Window | How much text a model can look at in one go.
Chunking | Cutting documents into pieces that are small enough to search.
Citation | A pointer from a claim to the page it was taken from.
Prompt Injection | Instructions hidden in a document that a model should only read.
Sandbox | A place where a program can run without being able to reach anything else.
Evaluation | Measuring answers against examples whose answers are known.
Hallucination | A fluent claim that no source supports.
Keyword Search | Matching the words themselves; hard to beat for names and error messages.
Knowledge Graph | Pages as points and links as lines, so that neighbourhoods show.
Human in the Loop | A person approves the steps that cannot be undone.
Summarisation | Saying less without saying something else.
Backlinks | The list of pages that point at this one.
Provenance | Knowing where a statement came from and who derived it.
Digest | A short account of what is new, written on a schedule.
Structured Output | An answer in a fixed shape that a program can check.
Query Expansion | Asking in the words the documents use, not only in your own.
Source Quality | Who wrote it, when, and what they were selling.
Deduplication | Three copies of a press release are one source.
Entity Resolution | Deciding that two names mean the same thing.
Freshness | How old an answer may be before it is wrong.
Orchestration | One program deciding which step comes next.
Subagents | Small helpers with one task and a clean desk.
Guardrails | Limits that hold whatever the model says.
Token Budget | What a question may cost before it has to stop.
Fallback Model | A second choice for when the first one is down.
Local Models | Smaller, slower and entirely yours.
Batch Processing | Doing the slow work at night, at half the price.
Audit Log | What was done, when, and at whose request.
""",
        "articles": """
Compile first, retrieve second | Knowledge Compiler; Retrieval; Chunking; Provenance | Searching raw documents returns fragments that each make sense alone. Turning the sources into pages first costs one pass, and every later question starts from something a person can read.
Keyword search still wins on error messages | Keyword Search; Embeddings; Reranking; Evaluation | On two hundred real questions, meaning-based search was better for "how do I" and much worse for anything with a number in it. Running both and reranking the union beat each of them.
What an assistant should forget | Agent Memory; Context Window; Summarisation; Forgetting Curve | Keeping every conversation made the assistant slower and more certain of old decisions. A weekly pass that merges duplicates and drops what was never used again worked better than a larger memory.
An answer without a citation is a draft | Citation; Hallucination; Provenance; Evaluation | We stopped arguing about whether an answer was right once each claim carried a number. Wrong answers did not disappear; they became quick to spot.
Treat every page as untrusted | Prompt Injection; Sandbox; Tool Use; Human in the Loop | A web page can ask the model to do things. Giving the reading step no tools at all removed a whole class of problems for the price of one extra call.
Cutting documents where the author did | Chunking; Structured Output; Retrieval; Embeddings | Splitting every five hundred words separates the warning from the step it belongs to. Headings are where the author already said "new subject".
How much context is too much | Context Window; Retrieval; Reranking; Summarisation | Eight good pages gave better answers than forty mediocre ones. The extra pages were not ignored; they were quoted.
A small evaluation set beats a long debate | Evaluation; Human in the Loop; Testing Effect; Citation | Thirty questions with known answers, checked by hand once, ended a month of opinions about models. Adding every surprising failure keeps the set honest.
Paying once for the start of the prompt | Prompt Caching; Context Window; Caching | Moving the part that changes to the end of the prompt cut the bill by more than half. Nothing else in the request had to change.
Links are the cheapest index | Backlinks; Knowledge Graph; Knowledge Compiler; Interleaving | A page with six incoming links explains itself. Following links from one good result found the missing page more often than a second search did.
Approve the last step, not every step | Human in the Loop; Tool Use; Sandbox; Idempotency | People who confirm forty harmless actions will confirm the forty-first too. Asking only before something leaves the machine made the question worth reading.
A weekly digest that people open | Digest; Summarisation; Knowledge Compiler; Attention | Three sentences on what changed and why it matters, then the list. When the list came first nobody reached the sentences.
""",
    },
    "learning": {
        "tags": ["learning", "notes", "habits"],
        "ghosts": ["Personal Curriculum", "Reading Speed"],
        "concepts": """
Spaced Repetition | Reviewing something just before you would forget it.
Active Recall | Answering from memory first, looking it up second.
Note-Taking | Writing down what you understood, not what was said.
Attention | The budget that everything else in learning is paid from.
Forgetting Curve | How quickly an unused memory fades, and how each review slows it down.
Interleaving | Mixing related problems instead of finishing one kind at a time.
Testing Effect | Being asked helps more than reading the page again.
Deliberate Practice | Working on the part you cannot do yet, with quick feedback.
Feedback Loop | The time between doing something and finding out how it went.
Working Memory | The few things you can hold in mind at once.
Elaboration | Explaining why something is true in your own words.
Atomic Notes | One idea per note, so that it can be linked from anywhere.
Habit Stacking | Hanging a new habit on one you already have.
Desirable Difficulty | Practice that feels slower and lasts longer.
Transfer | Using something you learned in a place that looks different.
Plateau | Weeks without visible progress, often just before some.
Evergreen Notes | Notes that are rewritten as you learn, instead of filed and left.
Reading Queue | What you want to read, in an order you did not choose today.
Weekly Review | Half an hour to look back, tidy up and choose what is next.
Teaching | The fastest way to find the holes in what you know.
Mental Models | A few simple pictures that fit many situations.
Curiosity | The only motivation that does not run out by February.
Marginalia | A conversation with a book, in pencil.
Outline First | Knowing where a text goes before you write how it gets there.
""",
        "articles": """
Five minutes of recall after every article | Active Recall; Testing Effect; Note-Taking | Closing the page and writing down three things I remembered did more than any highlighting. The notes are shorter, and I can still explain them a month later.
Why cramming feels better than it works | Spaced Repetition; Forgetting Curve; Desirable Difficulty | Reading the same chapter four times in a night produces confidence. Reading it four times in a month produces knowledge, and feels worse the whole way.
Notes that link instead of notes that pile up | Atomic Notes; Evergreen Notes; Note-Taking; Backlinks | A folder of four hundred notes was an archive. Splitting the good ones into single ideas and linking them turned it into something I look things up in.
Practise the bar you keep getting wrong | Deliberate Practice; Feedback Loop; Plateau | Playing the whole piece again hides the mistake in four minutes of things that already work. Ten slow repetitions of two bars moved the tempo within a week.
Mixing problems on purpose | Interleaving; Transfer; Desirable Difficulty | Twenty exercises of one kind teach you to apply a method. Mixed exercises teach you to recognise which method is needed, which is the harder half.
The weekly review, cut to twenty minutes | Weekly Review; Reading Queue; Habit Stacking; Digest | It survived once it had three questions and a fixed place: after the bread goes into the oven on Saturday. Everything I tried before that was too ambitious to repeat.
A reading queue you can trust | Reading Queue; Attention; Weekly Review | Saving an article is a decision not to read it. Limiting the list to ten, and deleting the oldest when an eleventh arrives, made it a list again.
Explain it to someone who can interrupt | Teaching; Elaboration; Working Memory | The first question showed me what I had skipped. Writing for an imagined reader helps; a real one is much less polite.
Sleep on it, literally | Spaced Repetition; Deep Sleep; Forgetting Curve | An evening session followed by a normal night beat a longer one that ran past midnight. The review the next morning took half as long.
What a plateau is for | Plateau; Deliberate Practice; Feedback Loop; Training Load | Six flat weeks ended when I stopped measuring the result and measured the exercise. Progress had moved to a place that my chart did not show.
Small notebooks, big margins | Note-Taking; Elaboration; Working Memory | The margin is for the question, the page is for the answer. Covering one and saying the other turns old notes into a test.
""",
    },
    "sleep": {
        "tags": ["health", "habits", "energy"],
        "ghosts": ["Seasonal Light", "Shift Work"],
        "concepts": """
Sleep | A third of the day that decides how the other two thirds go.
Circadian Rhythm | The body's own clock, set mostly by light.
Morning Light | Daylight soon after waking, the strongest signal the clock gets.
Deep Sleep | The slow, heavy part of the night, mostly before two o'clock.
Sleep Pressure | The tiredness that builds with every hour awake.
Caffeine | Blocks the signal of tiredness for hours; it does not remove the tiredness.
Nap | Twenty minutes in the early afternoon, and no longer.
Bedroom Temperature | Cooler than the living room, by a few degrees.
Wind-Down | The last hour of the day, made boring on purpose.
Sleep Debt | What a week of short nights adds up to.
Resting Heart Rate | A slow daily number that shows strain before you feel it.
Zone Two Training | Easy effort at which you can still talk.
Training Load | How much you did lately compared with what you are used to.
Recovery | The part of training in which you get better.
Hydration | Drinking enough, mostly before you are thirsty.
Evening Meals | Dinner early enough that the night is not spent digesting it.
Screen Light | Bright light at the hour the clock expects dusk.
Consistent Wake Time | Getting up at the same time, weekends included.
""",
        "articles": """
The wake time matters more than the bedtime | Consistent Wake Time; Circadian Rhythm; Sleep Pressure | Going to bed earlier only gave me more time awake in bed. Getting up at the same time every day for three weeks moved the bedtime by itself.
Ten minutes outside before the first screen | Morning Light; Circadian Rhythm; Screen Light; Bike Commute | Even an overcast morning is many times brighter than a kitchen. The easiest version to keep was the one with a destination.
Where the afternoon coffee goes at night | Caffeine; Deep Sleep; Sleep Pressure | Half of a three o'clock coffee is still there at bedtime. I slept just as long and woke up less rested, which is why it took so long to notice.
A cooler room, a better night | Bedroom Temperature; Deep Sleep; Thermal Mass; Night Setback | Two degrees less did more than the new pillow. In a well insulated house that takes planning: the walls remember the afternoon.
Easy runs should be embarrassing | Zone Two Training; Training Load; Recovery | If you cannot tell a story while running, it is not an easy run. Slowing down on four days made the fifth one faster.
Reading a resting heart rate without panic | Resting Heart Rate; Recovery; Hydration; Sleep Debt | A single high morning means a late dinner. Five in a row meant I was getting ill, two days before I felt it.
The boring last hour | Wind-Down; Screen Light; Evening Meals; Habit Stacking | Same lamp, same chair, same tea. The point of the routine is that nothing in it is interesting enough to stay up for.
Paying back a short week | Sleep Debt; Nap; Consistent Wake Time | One long lie-in shifts the clock and helps less than it feels. Two early nights and a short nap paid it back without a second bad Monday.
What a nap is good for | Nap; Sleep Pressure; Attention | Twenty minutes restored the afternoon; fifty ruined the evening. The alarm goes on before the shoes come off.
Training by bike without noticing | Zone Two Training; Bike Commute; Training Load; Hills | Forty easy minutes a day add up to more than a weekend plan ever did, because nobody has to decide to start.
""",
    },
    "bread": {
        "tags": ["baking", "kitchen", "fermentation"],
        "ghosts": ["Laminated Dough", "Ancient Grains", "Steam Oven"],
        "concepts": """
Sourdough | Bread raised by wild yeast and bacteria instead of a packet.
Starter | Flour and water that you keep alive and feed.
Fermentation | Microbes turning sugar into gas, acid and flavour.
Gluten | The stretchy net that holds the gas in.
Hydration of Dough | The weight of the water as a share of the weight of the flour.
Bulk Fermentation | The first long rise, when most of the flavour appears.
Proofing | The last rise, after shaping.
Autolyse | Flour and water left alone before anything else happens.
Stretch and Fold | Building strength in a wet dough without kneading.
Oven Spring | The jump a loaf makes in its first ten minutes of heat.
Scoring | The cut that tells the loaf where to open.
Baker's Percentage | Every ingredient written as a share of the flour.
Whole Grain Flour | Flour with the bran and germ still in it: more flavour, more thirst.
Dutch Oven | A heavy pot that keeps the steam around the loaf.
Cold Retard | A slow night in the fridge that fits baking around a job.
Crumb | The inside of the loaf, and a record of what went wrong.
Dough Temperature | The number that explains most surprises.
Sourdough Discard | What you take out before feeding, and far too good to throw away.
Preferment | Part of the dough, started the day before.
Salt | Two percent: flavour, strength and a slower rise.
""",
        "articles": """
A loaf that fits around a working day | Cold Retard; Sourdough; Bulk Fermentation; Proofing | Mix after dinner, shape before bed, bake when you want breakfast. The fridge does the waiting, and the flavour is better for it.
Measure the dough, not the clock | Dough Temperature; Bulk Fermentation; Fermentation | The recipe says four hours and means four hours in somebody else's kitchen. At nineteen degrees mine needs seven; a thermometer explained two years of flat loaves.
Keeping a starter alive with almost no effort | Starter; Sourdough Discard; Fermentation | Once a week, a spoon of old starter, a spoon of flour, a spoon of water. It has survived three holidays in the back of the fridge.
Reading the crumb | Crumb; Proofing; Gluten; Feedback Loop | Large holes near the crust and a dense middle mean it went in too early. One photograph per loaf, with the times next to it, taught me more than another recipe.
Wet dough without the mess | Hydration of Dough; Stretch and Fold; Gluten; Autolyse | Eighty percent water is easy once you stop kneading. Four folds in two hours and wet hands do the work that flour on the table used to do.
Steam is most of the crust | Dutch Oven; Oven Spring; Scoring | A closed pot for twenty minutes, then an open one for twenty more. The first half decides the shape, the second decides the colour.
Recipes in percentages | Baker's Percentage; Salt; Hydration of Dough; Preferment | Written as shares of the flour, five recipes turned out to be the same one. Scaling from one loaf to four became a multiplication.
More whole grain, one step at a time | Whole Grain Flour; Hydration of Dough; Autolyse; Sourdough | Each extra ten percent of whole grain asks for a little more water and a little less time. Changing both at once is how I made a doorstop.
Crackers, pancakes and other uses of discard | Sourdough Discard; Starter; Salt | It is flour and water with a head start. Rolled thin with oil and salt it is gone before the bread is.
Baking when electricity is cheap | Dutch Oven; Heat Pump; Load Shifting; Cold Retard | Two loaves in a hot oven cost little more than one. Shifting the bake to the sunny hours made it nearly free from April on.
Rye, honestly | Whole Grain Flour; Starter; Dough Temperature; Crumb | Rye does not build a net and does not want to be kneaded. Treat it like a stiff batter, wait a day before cutting it, and it keeps for a week.
""",
    },
    "garden": {
        "tags": ["garden", "soil", "seasons"],
        "ghosts": ["Rain Garden", "Seed Library", "No-Dig Potatoes"],
        "concepts": """
Soil Health | Living soil that holds water, feeds plants and stays where it is.
Compost | Kitchen and garden waste on its way to becoming soil.
Mulch | A cover that keeps water in and weeds down.
Crop Rotation | Not growing the same family in the same bed two years running.
Companion Planting | Neighbours that help each other, or at least do not compete.
Succession Sowing | A short row every two weeks instead of a glut in July.
Raised Bed | Better drainage, earlier warmth and more watering.
Drip Irrigation | Water at the root, a little at a time.
Cover Crop | Something green that protects a bed over winter.
Seed Starting | Six weeks on a windowsill to win a month outside.
Hardening Off | Getting indoor seedlings used to wind and sun.
Pollinators | The visitors that turn flowers into fruit.
Last Frost Date | The day the calendar of a garden is counted from.
Leaf Mould | Autumn leaves, a wire cage and a year of patience.
Nitrogen Fixing | Beans and clover borrowing from the air.
Slugs | The reason to sow twice.
Rainwater Tank | A roof, a gutter and a barrel.
Perennial Vegetables | Plant once, harvest for years.
Pruning | Taking away wood so that the rest gets light.
Microclimate | The warm wall, the frosty corner, the windy gap.
""",
        "articles": """
Stop digging, start covering | Soil Health; Mulch; Compost | Two beds, one dug and one covered, side by side for three summers. The covered one needed half the water and a tenth of the weeding.
Compost that heats up | Compost; Fermentation; Leaf Mould | A heap is a recipe: something green, something brown, enough air. When it steams in the morning the ratio is right.
Lettuce every week, not all at once | Succession Sowing; Seed Starting; Slugs | One tray every second Sunday from March to August. The habit was harder to keep than the lettuce.
Beans where the cabbages were | Crop Rotation; Nitrogen Fixing; Cover Crop | A plan on one sheet of paper with four beds and four colours. Every spring the colours move one place to the left.
Watering at the root | Drip Irrigation; Rainwater Tank; Mulch; Raised Bed | A hose on a timer and a barrel under the gutter carried the tomatoes through a dry June. Leaves that stay dry also stay healthy.
Know your cold corner | Microclimate; Last Frost Date; Hardening Off | Four cheap thermometers for one winter showed a difference of three degrees across a very small garden. The beans moved.
What flowers do for a vegetable bed | Pollinators; Companion Planting; Soil Health | A strip of marigolds and borage takes a tenth of the space. The courgettes set twice as much fruit, or so it seemed; the control bed is planned for this year.
Vegetables that come back by themselves | Perennial Vegetables; Pruning; Soil Health | Asparagus is a decision for twenty years, sorrel for ten. Both ask for almost nothing after the second spring.
A garden log in five lines a week | Last Frost Date; Weekly Review; Note-Taking; Succession Sowing | Date, weather, sown, eaten, noticed. The fifth column is the one I read in February.
Leaves are not rubbish | Leaf Mould; Mulch; Cover Crop | A cage of leaves shrinks to a third in a year and holds water like a sponge. The street sweeps up what the beds are missing.
Seedlings on a kitchen windowsill | Seed Starting; Hardening Off; Microclimate; Morning Light | Tall and pale means more light, not more warmth. Turning the tray every morning straightened them out.
""",
    },
    "home": {
        "tags": ["home", "energy", "renovation"],
        "ghosts": ["Heat Pump Dryer", "Hydronic Balancing", "Community Battery"],
        "concepts": """
Heat Pump | Moves heat from outside to inside, and uses less electricity than the heat it delivers.
Insulation | The cheapest heat is the heat that stays.
Air Sealing | Closing the gaps before buying anything with a motor.
Flow Temperature | How hot the water in the radiators is; lower is cheaper.
Thermal Mass | Heavy walls and floors that store warmth and give it back later.
Night Setback | Letting the house cool a little overnight, if it pays.
Ventilation | Fresh air on purpose instead of by accident.
Heat Recovery | Warming the incoming air with the outgoing air.
Solar Panels | Electricity at noon, which is not when you need most of it.
Load Shifting | Running the big consumers when power is plentiful.
Home Battery | A day of storage, not a season.
Thermal Bridge | A cold path through a warm wall.
Humidity | Too dry in January, too wet in the corner behind the wardrobe.
Radiator Sizing | Large and lukewarm beats small and hot.
Smart Thermostat | A clock with opinions about your heating.
Hot Water Tank | The simplest battery in the house.
Window Glazing | Two panes, three panes, and the frame between them.
Blower Door Test | A fan in the doorway that finds every leak.
Energy Monitoring | Knowing what the house uses while everybody is asleep.
""",
        "articles": """
Lower the flow temperature first | Flow Temperature; Radiator Sizing; Heat Pump | We turned the water down by five degrees each week until one room complained. It costs nothing, and it tells you whether a heat pump will work before you buy one.
Find the leaks before you insulate | Air Sealing; Blower Door Test; Insulation; Thermal Bridge | A fan in the front door and a cold morning showed eleven gaps, nine of them around pipes. Closing them took a weekend.
What our house uses while we sleep | Energy Monitoring; Load Shifting; Hot Water Tank | One hundred and eighty watts, all night, all year. Half of it was a pump that nobody had thought about since the day it was fitted.
Is a night setback worth it? | Night Setback; Thermal Mass; Smart Thermostat; Heat Pump | In a light building yes, in a heavy one hardly. Two weeks of each, with the outside temperature written next to them, gave an answer for this house.
Solar panels and the empty house at noon | Solar Panels; Load Shifting; Home Battery; Hot Water Tank | The dishwasher moved to noon, then the hot water. Together they used more of our own electricity than the battery we did not buy would have.
Fresh air without throwing the heat away | Ventilation; Heat Recovery; Humidity | Opening the windows for five minutes works, if somebody does it. A small unit with heat recovery does it while nobody is at home.
The corner behind the wardrobe | Humidity; Thermal Bridge; Ventilation; Insulation | Mould is a thermometer: it shows where the wall is cold. Moving the wardrobe ten centimetres bought time to fix the cause.
Three panes or a better frame | Window Glazing; Insulation; Air Sealing | The glass gets the attention and the frame gets the draught. New seals on the old windows closed half of the gap for a small part of the price.
A heat pump in an old house, one winter later | Heat Pump; Flow Temperature; Insulation; Energy Monitoring | The first cold week was the test: radiators lukewarm, rooms warm, meter calm. What made it work happened the summer before, in the attic.
A tank is a battery | Hot Water Tank; Load Shifting; Solar Panels | Heating water at noon stores sunshine for the evening shower without a gram of lithium. The timer cost less than a pizza.
""",
    },
    "cycling": {
        "tags": ["cycling", "city", "transport"],
        "ghosts": ["Cargo Bike Sharing", "Winter Tyres"],
        "concepts": """
Bike Commute | The daily trip that replaces a bus ticket and a gym.
Protected Bike Lane | A kerb between the bicycle and the traffic.
Traffic Calming | Streets that make slow driving feel natural.
Cargo Bike | Children, shopping or a fridge, without a van.
Induced Demand | Wider roads filling up again.
Tyre Pressure | Softer than most people think, especially when it is wet.
Bike Maintenance | Ten minutes a month instead of a repair in the rain.
Chain Wear | A cheap part that ruins expensive ones when ignored.
Hills | Where gears and patience matter.
Rain Gear | The difference between weather and an excuse.
Bike Lights | Being seen first, seeing second.
Secure Parking | The reason people do or do not take the good bike.
School Street | A street closed to cars for half an hour, twice a day.
Fifteen-Minute City | Daily errands within a short walk or ride.
Junction Design | Where most crashes happen, and most of them can be designed away.
Bus Priority | A lane that moves sixty people at a time.
Travel Time Budget | People travel about as long as ever, only further.
Street Trees | Shade, slower cars and a reason to walk.
""",
        "articles": """
A month of commuting by bike, in numbers | Bike Commute; Travel Time Budget; Rain Gear | Twenty-one working days, two of them really wet. Door to door it was four minutes slower than the train on average, and never late.
Paint is not protection | Protected Bike Lane; Junction Design; Traffic Calming | A line on the road is where cars stop to unload. Counts before and after the kerb went in showed who had been missing: children and older people.
One more lane | Induced Demand; Bus Priority; Travel Time Budget | The new lane was full again within three years. The same money spent on a bus lane moved more people in the first month.
The ten-minute monthly check | Bike Maintenance; Chain Wear; Tyre Pressure; Habit Stacking | Air, chain, brakes, bolts, in that order, on the first Sunday. The chain gauge has paid for itself four times.
Softer tyres, faster rides | Tyre Pressure; Hills; Bike Maintenance | On a rough street a hard tyre bounces and a soft one rolls. Dropping the pressure by a fifth felt slower and was not.
Selling the second car | Cargo Bike; Secure Parking; Fifteen-Minute City | We wrote down every trip for eight weeks before deciding. Three of them had needed a car, and one of those was to the tyre shop.
Half an hour without cars at the school gate | School Street; Traffic Calming; Junction Design | Two folding barriers and two volunteers. The complaints stopped in the second week, when the noise did.
Being seen from the side | Bike Lights; Junction Design; Rain Gear | Most lights point where you are going. Reflective tyre walls and a light on the helmet cover the direction the car is coming from.
Trees slow cars down | Street Trees; Traffic Calming; Microclimate; Mulch | A narrow, shaded street feels faster than it is, so people drive slower. It is also four degrees cooler in August.
Everything within fifteen minutes | Fifteen-Minute City; Bus Priority; School Street; Attention | I drew a circle around the front door and marked what was missing: a hardware shop and a quiet place to read. Everything else was already there.
""",
    },
}

# Where two subjects meet: what makes a map of notes worth looking at.
BRIDGES = """
Working Memory; Caching; Context Window
Forgetting Curve; Eviction Policy; Agent Memory
Feedback Loop; Evaluation; Crumb
Fermentation; Compost; Soil Health
Thermal Mass; Microclimate; Dough Temperature
Dough Temperature; Bedroom Temperature; Fermentation
Load Shedding; Load Shifting; Training Load
Recovery; Spaced Repetition; Deep Sleep
Attention; Morning Light; Wind-Down
Rate Limiting; Drip Irrigation; Backpressure
Snapshot; Weekly Review; Digest
Rainwater Tank; Hot Water Tank; Home Battery
Street Trees; Mulch; Humidity
Bike Maintenance; Runbook; Habit Stacking
Backlinks; Atomic Notes; Knowledge Graph
Freshness; Time to Live; Evergreen Notes
Travel Time Budget; Token Budget; Attention
Bike Commute; Morning Light; Zone Two Training
Energy Monitoring; Resting Heart Rate; Feedback Loop
Seed Starting; Starter; Preferment
"""

DIGESTS = [
    ("2026-W46", "2026-11-15", "Weekly digest: 9 to 15 November",
     "The house was the subject of the week. Three articles look at [[Flow Temperature]] and [[Air Sealing]] and agree on "
     "the order of work: close the gaps, turn the water down, and only then compare heat pumps."),
    ("2026-W47", "2026-11-22", "Weekly digest: 16 to 22 November",
     "A quiet week for sources and a busy one for links. The notes on [[Spaced Repetition]] and on [[Deep Sleep]] now "
     "point at each other, and [[Fermentation]] has become the bridge between the kitchen and the compost heap."),
    ("2026-W48", "2026-11-29", "Weekly digest: 23 to 29 November",
     "Two lines that ran side by side all autumn met this week. The notes on [[Retrieval]] and those on "
     "[[Spaced Repetition]] describe the same trade-off: what to keep close, and what to look up again when it is needed.\n\n"
     "## What stood out\n\n"
     "Three sources compare ways of giving a model the right pages, and all three put readable pages ahead of clever search. "
     "[[Citation]] is the thread between them: an answer that names its pages can be checked, and one that does not is a draft.\n\n"
     "In the kitchen, the [[Cold Retard]] experiments are done. An overnight rise in the fridge fits around a working day and "
     "tastes better than the four-hour version; the only cost is planning a day ahead."),
]

ANSWERS = [
    ("20261124-193000-why-do-my-loaves-come-out-flat", "2026-11-24", "Why do my loaves come out flat in winter?",
     "Most likely because the dough is colder, not because the recipe is wrong. At about nineteen degrees the first rise takes "
     "far longer than the usual four hours [1], and a loaf that goes into the oven too early shows large holes near the crust "
     "above a dense middle [2].\n\nMeasure the dough after mixing and let it rise until it has grown by half, however long that takes.",
     ["Measure the dough, not the clock", "Reading the crumb"]),
    ("20261117-081500-what-to-do-before-a-heat-pump", "2026-11-17", "What should be done before buying a heat pump?",
     "Two things that cost little. Lower the flow temperature step by step until a room gets too cold; that shows whether the "
     "radiators are large enough [1]. And close the air leaks first, because every gap makes the machine you need larger [2].",
     ["Lower the flow temperature first", "Find the leaks before you insulate"]),
]

# The page the README shows being read: more than the generated sections below.
FEATURE = "Compile first, retrieve second"
FEATURE_BODY = """
## Why fragments disappoint

A search over raw documents finds the paragraph that sounds most like the question. It does not know that the next
paragraph takes it back. [[Chunking]] decides what can be found, before anybody has asked anything.

| | Search raw documents | [[Knowledge Compiler]] first |
|---|---|---|
| Cost | with every question | once per source |
| Result | fragments | pages with links |
| Errors | hidden in the answer | visible on the page |

![Time to a good answer, by how the notes were prepared](files/answer-time.png)

The numbers are in [measurements.pdf](files/measurements.pdf).

## What it asks for

Discipline about [[Provenance]]: a compiled page is derived, and the source wins when they differ. A link to
[[Answer Evaluation Set]] with no page behind it is a useful reminder of what is missing.
"""


def _rows(text: str) -> list[list[str]]:
    return [[part.strip() for part in line.split(" | ")] for line in text.strip().splitlines()]


def _slug(title: str) -> str:
    return "-".join("".join(ch if ch.isalnum() else " " for ch in title.lower().replace("'", "")).split())


def _front(**fields: str) -> str:
    return "---\n" + "\n".join(f"{key}: {value}" for key, value in fields.items()) + "\n---\n\n"


def seed(writer, prefix: str, areas: list[str] | None = None) -> None:
    """Write the KB through `writer.upload`; `areas` picks some of the subjects (default: all)."""
    rnd = random.Random(11)
    chosen = {name: AREAS[name] for name in (areas or AREAS)}
    concepts: dict[str, tuple[str, str]] = {}  # name -> (area, definition)
    articles = []
    for area, data in chosen.items():
        for name, definition in _rows(data["concepts"]):
            concepts[name] = (area, definition)
        for title, links, text in _rows(data["articles"]):
            articles.append({"area": area, "title": title, "links": [c.strip() for c in links.split(";")], "text": text})

    # A year of reading: the subjects take turns, the newest article is from late November.
    by_area = [[a for a in articles if a["area"] == area] for area in chosen]
    order = [a for turn in range(max(map(len, by_area))) for group in by_area for a in group[turn:turn + 1]]
    first = next((i for i, a in enumerate(order) if a["title"] == FEATURE), 0)
    order = order[first + 1:] + order[:first + 1]  # the feature page is the newest
    step = 325 / max(1, len(order) - 1)  # up to 26 November, the week of the newest digest
    for i, article in enumerate(order):
        day = int(i * step)
        month, rest = divmod(day, 30)
        article["date"] = f"2026-{month + 1:02d}-{min(rest + 1, 28):02d}"
        article["stem"] = f"{article['date'].replace('-', '')}-{_slug(article['title'])}"
        # The subject's hubs, and now and then one of another subject: a KB is a web, not eight piles.
        hubs = [n for n, (area, _) in concepts.items() if area == article["area"]][:5]
        extra = [h for h in hubs if h not in article["links"]]
        article["extra"] = list(dict.fromkeys([hubs[0], *rnd.sample(extra, min(1, len(extra)))]))[:2]
        article["links"] = [c for c in article["links"] if c in concepts]
    titles = {a["title"]: a for a in order}

    if FEATURE in titles:
        writer.upload(f"{prefix}wiki/files/answer-time.png", bars_png([92, 80, 66, 58, 24]))
        writer.upload(f"{prefix}wiki/files/measurements.pdf", page_pdf("Time to a good answer, 5 set-ups (invented)"))

    index = ["# Notes", "", "## Articles", ""]
    for i, a in enumerate(order):
        data = AREAS[a["area"]]
        tags = [data["tags"][0], *rnd.sample(data["tags"][1:], 1)]
        if a["title"] == FEATURE:
            tags = data["tags"]
        url = f"https://example.org/{a['area']}/{_slug(a['title'])}"
        raw = f"raw/{a['stem']}.md"
        front = _front(title=f'"{a["title"]}"', source=raw, date=a["date"], tags=f"[{', '.join(tags)}]",
                       original_link=url, source_kind="article")
        same = [b for b in order if b["area"] == a["area"] and b is not a]
        near = rnd.sample(same, min(2, len(same)))
        also = " and ".join(f"[[{b['stem']}|{b['title']}]]" for b in near)
        body = f"# {a['title']}\n\n{a['text']}\n"
        if a["title"] == FEATURE:
            body += FEATURE_BODY + f"\n## See also\n\n{also}.\n"
        else:
            points = "\n".join(f"- **[[{c}]]**: {concepts[c][1][0].lower()}{concepts[c][1][1:]}" for c in a["links"])
            ghost = f" Still to write: [[{rnd.choice(data['ghosts'])}]]." if i % 2 else ""
            hubs = " and ".join(f"[[{c}]]" for c in a["extra"])
            body += (f"\n## Key ideas\n\n{points}\n\n## How it fits\n\nPart of the notes on {hubs}. "
                     f"See also {also}.{ghost}\n")
        writer.upload(f"{prefix}wiki/{a['stem']}.md", front + body)
        writer.upload(f"{prefix}{raw}", _front(title=f'"{a["title"]} (source)"', source=url, date=a["date"],
                                               original_link=url, source_kind="raw") + a["text"] + "\n")
        index.append(f"- {a['date']} [[{a['stem']}|{a['title']}]]")

    index += ["", "## Concepts", ""]
    names = list(concepts)
    for name, (area, definition) in concepts.items():
        own = [n for n in names if concepts[n][0] == area and n != name]
        # Weighted towards the hubs, so that a subject has a centre; then the other subjects it touches.
        related = [own[0], *rnd.sample(own[1:6], 1), *rnd.sample(own, 2)]
        for row in BRIDGES.strip().splitlines():
            group = row.split("; ")
            related += [n for n in group if n in concepts and n != name] if name in group else []
        related = list(dict.fromkeys(related))
        about = [a for a in order if name in a["links"]]
        body = f"{definition}\n\n"
        if about:
            body += "## Where it comes up\n\n" + "\n".join(f"- [[{a['stem']}|{a['title']}]]" for a in about) + "\n\n"
        body += "## Related\n\n" + "\n".join(f"- [[{n}]]: {concepts[n][1][0].lower()}{concepts[n][1][1:]}" for n in related) + "\n"
        writer.upload(f"{prefix}wiki/concepts/{_slug(name)}.md",
                      _front(title=f'"{name}"', date="2026-11-29", tags=f"[{AREAS[area]['tags'][0]}]", source_kind="concept") + body)
        index.append(f"- [[{name}]]")
    writer.upload(f"{prefix}wiki/index.md", "\n".join(index) + "\n")
    writer.upload(f"{prefix}wiki/log.md", "# Log\n\n- 2026-11-29 compile: ok\n")

    writer.upload(f"{prefix}outputs/.gitkeep", "")  # wiki/ and outputs/ side by side: agent2kb's layout
    for stem, date, question, answer, sources in ANSWERS:
        if all(s in titles for s in sources):
            cited = "\n".join(f"- [{n}] [[{titles[s]['stem']}|{s}]]" for n, s in enumerate(sources, 1))
            writer.upload(f"{prefix}outputs/{stem}.md", _front(title=f'"{question}"', date=date, source="a2kb query",
                          source_kind="query_output") + f"{answer}\n\n## Sources\n\n{cited}\n")
    for stem, date, title, text in DIGESTS if areas is None else []:
        week = [a for a in order if a["date"] <= date][-4:]
        listed = "\n".join(f"- [[{a['stem']}|{a['title']}]]" for a in reversed(week))
        writer.upload(f"{prefix}outputs/weekly/{stem}.md", _front(title=f'"{title}"', date=date, source_kind="digest")
                      + f"# {title}\n\n## In short\n\n{text}\n\n## New this week\n\n{listed}\n\n## Worth a follow-up\n\n"
                      "- Compare the two notes that disagree.\n- Write the page that three others already link to.\n")
