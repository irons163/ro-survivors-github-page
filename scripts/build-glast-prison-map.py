"""Build the cell block of Glast Heim Underprison F2 from the local client data."""
from build_native_stage import import_native_stage
from build_pyramid_assets import MapCrop


# North-up GAT cells. Keep the walled cell block in the middle of gl_prison1:
# the cells along its north and west walls and the open yard. The ring
# corridor and the side wings stay as scenery: the battle keeps the hero and the
# monsters 14 cells inside the map edge, so the crop leaves 16 around the yard.
CELL_BLOCK = MapCrop(
    bounds=(80, 10, 190, 124),
    rooms=((96, 26, 174, 108),),
    start=(132, 102),
)

if __name__ == "__main__":
    # Hunter Fly (Labyrinth) and Cramp already have full sheets.
    # The extracted data has no external BGM directory. Share the castle theme.
    actors = (("skel_prisoner", "skel_prisoner"), ("zombie_prisoner", "zombie_prisoner"),
              ("injustice", "injustice"), ("rybio", "rybio"), ("phendark", "phendark"),
              ("zealotus", "zherlthsh"))
    import_native_stage("gl_prison1", "gl_prison1", actors, __doc__, crop=CELL_BLOCK, shared_bgm="glast")
