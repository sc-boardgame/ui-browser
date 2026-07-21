# Hookup of server & ui-boardgame

The goal is to hookup the current UI prototype to an actual game using the server/.

## Clarification
NOT ALL REQUIRED UI ELEMENTS EXIST YET - MOST DON'T!
The current view that exists in the ui is very basic. Connected planets, units on the planet areas, resource cards & workers, combat card hand, event cards in play.

Goal: 3 Phases

1. Build a completely separate Console Application: We want a dedicated console application that can interact with the server & theoretically fully play a game - basically a much more user friendly curl wrapper. This console application should live in a separate repo "ui-console/". The console should be userfriendly enough to prompt options for commands and the different subtasks that the player may need to execute.

2. Integrate the console in the ui-browser: On the right side of the browser screen there should be a vertical button to open a console. This console should be a relatively small modal that floats in the top right corner of the screen. This is supposed to be a VISUALIZATION of the separate ui-console/ application.

3. Hookup existing UI elements: If possible we want to be able to interact with ui elements to execute commands where the ui already supports it. This can use the console application as the same interface.

The goal is that it is possible to use both - either the Console or the UI to do actions in the game.

Read through ui-browser/docs/design/summarization.md to get up to speed. Also read through high
  level docs in rulesEngine/, ui-console/ and server/. Specifically look through the api references.
  Then see ui-browser/docs/agents/tasks/hookup1-plan/prompt.md - phase 3 is your task. Write a
  detailled implementation plan in ui-browser/docs/agents/tasks/hookup1-plan/hookup1-phase3/. Do not
  yet change any actual code. You should also read hookup1-phase2 for info on where we stand at the
  moment. Also ui-console/docs/design/