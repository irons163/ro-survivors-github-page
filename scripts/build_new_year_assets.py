"""Import Amatsu Field (ama_fild01) terrain, props, monsters and BGM from an extracted RO client.

python3 scripts/build-new-year-map.py --source /path/to/RAGNAROK_261002-assets
Build dependencies: Pillow and numpy. Runtime needs only the exported web assets.
"""
from build_native_stage import import_native_stage

# Amatsu Field: a shrine on the lake, torii, bamboo and cherry trees.
MAP = "ama_fild01"
FOLDER = "new_year"
# Amatsu residents from the client's navigation data (navi_mob_tw.lub), with Mi Gao, the Blazer and
# the rice cake that Japan's server pounds in Amatsu every New Year's Eve (モチリン).
# The Kapha is already in the game (sprites/kapha).
MONSTERS = (("karakasa", "karakasa"), ("increase_soil", "increase_soil"), ("poison_toad", "poison_toad"),
            ("blazzer", "blazzer"), ("antique_firelock", "antique_firelock"),
            ("miyabi_ningyo", "miyabi_ningyo"), ("shinobi", "shinobi"), ("tengu", "tengu"),
            ("event_ricecake", "event_ricecake"), ("kasa", "kasa"), ("incantation_samurai", "incantation_samurai"))
NPCS = (("npc_shrine_maiden", "4_f_jpnmu"),)
# Night lights: the stone lanterns along the paths and at the shrine.
LIGHTS = ("일본_석탑.rsm",)
# NEW_YEAR_SCRIPT.start sets where a run begins.
START = None


def main():
    # The shrine maiden stands still facing the plaza: one direction keeps her startup sheet small.
    import_native_stage(MAP, FOLDER, MONSTERS, __doc__, npcs=NPCS, light_models=LIGHTS,
                        front_npcs=("npc_shrine_maiden",), start=START, water=True)


if __name__ == "__main__":
    main()
