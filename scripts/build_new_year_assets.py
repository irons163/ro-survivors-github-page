"""Import Amatsu Field (ama_fild01) terrain, props, monsters and BGM from an extracted RO client.

python3 scripts/build-new-year-map.py --source /path/to/RAGNAROK_261002-assets
Build dependencies: Pillow and numpy. Runtime needs only the exported web assets.
"""
import numpy as np
from PIL import Image, ImageDraw, ImageFilter

from build_native_stage import import_native_stage
from build_pyramid_assets import MapCrop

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


class LakeCrop(MapCrop):
    """Only the shrine, its lake and the shore south of it can be walked. The lake is scenery that
    belongs to the arena, so it keeps its light and stays on the minimap; the closed land goes dark."""
    # The closed land: the meadow behind the lake's east shore, and everything past the south edge.
    CLOSED = ((400, 60), (212, 60), (226, 84), (232, 106), (241, 120), (246, 130), (257, 138), (257, 207),
              (0, 207), (0, 400), (400, 400))

    def lit(self, scale):
        x0, y0, x1, y1 = self.bounds
        light = Image.new("L", (round((x1-x0)*scale), round((y1-y0)*scale)), 255)
        ImageDraw.Draw(light).polygon([((x-x0)*scale, (y-y0)*scale) for x, y in self.CLOSED], fill=0)
        return np.asarray(light.filter(ImageFilter.GaussianBlur(5/3*scale)))/255

    def dim(self, shadow):
        # The ground's shading has 3 pixels per GAT cell.
        return np.round(shadow*(self.outside+(1-self.outside)*self.lit(3))).astype(np.uint8)

    def minimap(self, image, mask, gw, gh):
        x0, y0, x1, y1 = self.bounds
        scale = image.width/gw
        result = image.convert("RGBA").crop([round(v*scale) for v in self.bounds])
        light = np.asarray(Image.fromarray(self.lit(scale)).resize(result.size))
        pixels = np.asarray(result).astype(float)
        pixels[..., :3] *= (self.outside+(1-self.outside)*light)[..., None]
        return Image.fromarray(np.round(pixels).astype(np.uint8), "RGBA")


# North-up GAT cells. The whole field is six times larger than the Ice Dungeon's; the festival
# only needs its best corner. The start is the foot of the bridge, between its stone lanterns.
LAKE = LakeCrop(
    bounds=(50, 6, 290, 240),
    rooms=((82, 38, 205, 207), (205, 150, 257, 207)),
    start=(174, 191),
    outside=.45,
)


def main():
    # The shrine maiden stands still facing the plaza: one direction keeps her startup sheet small.
    import_native_stage(MAP, FOLDER, MONSTERS, __doc__, npcs=NPCS, light_models=LIGHTS,
                        front_npcs=("npc_shrine_maiden",), crop=LAKE, water=True)


if __name__ == "__main__":
    main()
