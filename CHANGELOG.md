# Changelog

## 0.2.3-beta

- Standing, walking, talking and alert starter poses no longer face backwards at side and three-quarter angles. Walkers now face the way they move. The 0.2.2 fix only covered seated poses; every starter strip now uses the same drawn direction.

## 0.2.2-beta

- Desk and sofa sitters now face the right way at oblique angles. Inspecting a sitter also frames them from the front of their actual seat.

## 0.2.1-beta

- Preserve the Hermes-managed Python dependencies when the installer launches Office checks and startup, so a clean HOME can install successfully.

## 0.2.0-beta

- The office follows your computer’s local time, with gradual dawn and dusk. Walls and plants fade when they block your view. Agents walk to the exit when they go offline.
- Smaller screens use a capped drawing buffer and texture cache. A graphics reset restores the room without a page reload.
- The renderer does less work between changes and keeps pinch, pan, and rotation responsive on touch screens.
- The office still runs only on your computer and shows status, not chats. The existing update command keeps your local looks and settings.

## 0.1.0-beta

- First public beta: a local 3D office with six starter looks, custom characters, and status for up to four local Hermes agents.
