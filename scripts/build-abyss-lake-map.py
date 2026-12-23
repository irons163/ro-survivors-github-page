"""Build Abyss Lake Underground Cave F3 and its dragons from the local client data."""
from build_native_stage import import_native_stage


if __name__ == "__main__":
    # The whole cave is the battlefield: one ring around sunken gold and the island in the middle.
    # The extracted data has no external BGM directory. Share the Geffen Dungeon theme.
    actors = (("novus", "novus"), ("novus_yellow", "novus_"), ("ferus", "ferus"), ("ferus_green", "ferus_"),
              ("acidus", "acidus"), ("acidus_silver", "acidus_"), ("dragon_egg", "dragon_egg"),
              ("hydrolancer", "hydro"), ("detale", "detale"))
    import_native_stage("abyss_03", "abyss_03", actors, __doc__, shared_bgm="geffen_dungeon", drop_black=True)
