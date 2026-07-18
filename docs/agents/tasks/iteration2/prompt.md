New tasks:

planets:
planet jpg file names have been renamed to include the same UD, LRD, UR, ... notations (assets/main/shared/marker/planetary/planets/). This should allow for correct mapping on the obj files (assets/main/shared/models/).
Each of the planets include its own name on the jpg, we don't need to write the name ourselves.

marker snappoints:
each planet is divided into separate areas. One planet can be devided into 2, 3 or 4 areas. planet jpg file naming includes this number.
2: planet is divided vertically in the middle
3: bottom half: divided vertically in the middle. upper half: divided diagonal to left and right (so that the 3 divider lines meet in the middle)
4: divided in the middle vertically and horizontally.
The data for this will come from the rulesEngine later, but for now we include it in the filename. Areas will also have additional attributes like how many units can be placed on there, and what type of unit (flying only, non-flying only, all)
Each of these areas need individual snappoints for markers. We don't need the general "on planet" snappoint that we have currently. Markers can only be in one of these areas.
Additional marker snappoints need to exist on the routes between 2 planets. this needs to be computed from the "UD, LRD, UR, ..."-notation where 2 planets are actually connected (this is also data that later on comes from the rulesEngine). Ignore the planet moria for now as that one is special
One additional EXACT marker snappoint needs to exist on each planet in the lower left corner (directly on this hexagon graphic -> look at the design image for this). This is where order markers will be placed. They need to snap directly on this point and when multiple markers are there, they need to be piled up and not next to each other.
It seems like you already attempted to place z-axis markers (half circles). these may connect to empty planet connectors (routes) to connect planets that are physically not directly next to each other. Make sure that the marker has the correct rotation (the round part of the half circle always needs to face away from the planet). The ruling where these can be placed is also handled by the rules engine later on, we don't focus on that for now. Use z-axis assets: assets/main/shared/marker/planetary/z-axis/


cards:

overall make all cards in the playfield a little bit larger

for event cards, new individual high quality files have been added here: assets/main/shared/cards/event/new/ (we may use these as example cards for this prototype)

move the hand cards further into the middle. they should already be revealed to the player. Make them even a little bit more bigger, but they shall partly protrude out of the bottom of the screen. The distance between the cards on the hand and how they overlap needs to be dynamically computed according to the amount of the cards. When hovering over the cards in general, they should be moved higher up (all completely visible). The individual card that is hovered over should be pulled up even more and should be enlarged and should be fully readable. It is important that this individual card is pulled up high enough so that it is still possible to reach all of the other cards with the mouse (to switch the card that is hovered over / enlarged). This should all be very similar to magic the gathering arena.


UI elements:

Faction logos: The correct assets shall be used.
assets/main/protoss/aldaris/marker/special/hero-processed.png
assets/main/protoss/tassadar/marker/special/hero-processed.png
assets/main/zerg/queenofblades/marker/special/hero-processed.png
assets/main/zerg/theovermind/marker/special/hero-processed.png
assets/main/terran/arcturusmengsk/marker/special/hero-processed.png
assets/main/terran/jimraynor/marker/special/hero-processed.png

resources:
use the cards at assets/main/shared/cards/Resources/ to display in the playarea. Make them relatively small. a resource card corresponds to an area on a planet (see file naming).
We place the resource cards at the same location where we currently have the ui placeholder. At the top of the playarea, always place assets/main/shared/cards/Resources/resource-crystal-default-processed.png and assets/main/shared/cards/Resources/resource-gas-default-processed.png next to each other. Below these, we then want to place the resource cards of the respective type (crystal, gas). Crystal and Gas of the same planet should always be next to each other. If we have multiple resource cards from the same planet and with the same type (eg. 2x crystal resource card), we overlap them so that only a small strip of the top of the first card is visible (only the actual resource field should be visible). The second card then lies on top of the first card, just a little bit below. Resource cards from other planets are placed below so they don't overlap with the other resource cards.
For this prototype, put resources from bhekar ro and from vyctorv and from tarsonis in the playarea.

