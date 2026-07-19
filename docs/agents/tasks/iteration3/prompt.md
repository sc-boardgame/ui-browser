Additional fixes:

Look at iteration2 docs first for info.

Marker:
Remove this weird square marker that exists at the bottom of every planet.

This is how it looks like at the moment: ui-browser/docs/agents/tasks/iteration3/current-looks.png

All order markers (hexagons): They are misaligned - move them a little bit further to the right and a little tiny bit further down. Also make them just a very tiny bit smaller. 

All Area snappoints: They all need to be moved up a little bit higher on planets with 3 areas.

All route-snappoints: introduce a new placeholder marker that can snapped to the route snappoints.

All Area markers (numbered squares): Make them much smaller (at least by half the size) - we need more space for markers on the different areas.
Area Marker stacking: When multiple markers are put on the same area snappoint, they currently just stack horizontally (one marker next to the other). We need a mechanism that distributes the markers evenly horizontally aswell (eg: 2 markers: next to each other, 3 markers: triangle (one over the 2 others), 4 markers: square, 5 markers: one in the middle, 4 around (like 5 on a dice), ...)


z-axis: you see on the image that they are totally wrong at the moment. They are all still the wrong way around (image and black background of the z-axis misaligned). Also they are at the wrong positions, they should CONNECT to the routes just like other planets. Also there need to be route snappoints there aswell.


Resource cards: We need to refactor this a bit:
Next to the module placeholder, we want 4 fields: 1: Unavailable Workers, 2: Available workers, 3: Crystal, 4: Gas
worker pools assets (background): assets/main/shared/cards/workerpools-processed.png
In the middle of the "Unavailable workers" section (left) and in the middle of the "Worker pool" (right) should be a slightly transparent but well readable number
Crystal asset: assets/main/shared/cards/Resources/resource-crystal-default-blank.png
Gas asset: assets/main/shared/cards/Resources/resource-gas-default-blank.png
On both of the resource assets:
On the right side: a number that fits the design of the respective asset (green gas, blue/white crystal)
On the left side: worker symbol: assets/main/terran/arcturusmengsk/marker/special/worker-processed.png with a number next to it or on it, indicating how many workers are placed on the resource (data obtained by server, ui does not need to compute anything)
Design: ui-browser/docs/agents/tasks/iteration3/resource-overview.png

When anything is this area is clicked, a big modal should pop up (taking around 80% of the screen in height and 25% of the screen in width. It should be aligned far left and far top).
This modal needs to support basic drag and drop with snappoints (workers on resource cards). This is where the resource cards should be shown in more detail (not in the planetarea like they are currently).
This type of modal should be a reusable system.

Cards: 
For all promintently displayed cards (on hover or on click for hand), display the card in big a little bit higher - so that it is still possible to click in the lower playarea ui on other cards
Hand: when hovering over the hand, this moves the event card section aswell to the left, which looks weird. The hand area may enlarge but 1. not only to the left, but also to the right (move the entire hand area a bit further left so that it doesn't collide with the card piles) and 2. other elements such as the event cards should not be moved by it aswell