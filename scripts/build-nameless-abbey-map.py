"""Build the three floors of Nameless Island Abbey and its undead from the local client data."""
from build_native_stage import import_native_stage
from build_pyramid_assets import FloorPlan


if __name__ == "__main__":
    # The three native maps share one canvas, 20 GAT cells apart and clear of the camera margin. ABBEY_FLOORS in
    # standalone-nameless-abbey.js uses the same GAT corners. The hero starts in the courtyard of floor 1.
    # Beelzebub's floor is only the altar rooms in its south-west corner.
    plan = FloorPlan(500, 210, (("abbey01", 5, 0), ("abbey02", 215, 25), ("abbey03", 375, 40)), (238, 105),
                     crops={"abbey03": (0, 120, 70, 190)})
    # The extracted data has no external BGM directory. Share the Glast Heim theme.
    actors = (("zombie_slaughter", "zombie_slaughter"), ("ragged_zombie", "ragged_zombie"),
              ("hell_poodle", "hell_poodle"), ("banshee", "banshee"), ("flame_skull", "flame_skull"),
              ("necromancer", "necromancer"), ("fallen_bishop", "fallingbishop"), ("beelzebub", "beelzebub_"))
    import_native_stage("nameless_abbey", "abbey_03", actors, __doc__, shared_bgm="glast_heim", drop_black=True, plan=plan)
