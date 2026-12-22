import { readFileSync, writeFileSync } from "node:fs";
import { deflateSync } from "node:zlib";
import protobuf from "protobufjs";

const schema = readFileSync(new URL("./svga.proto", import.meta.url), "utf8");
const Movie = protobuf.parse(schema).root.lookupType("Movie");

export function saveMovie(id, params, images, sprites) {
  const file = "public/gifts/" + id;
  const movie = { version: "2.0", params, images, sprites };
  const error = Movie.verify(movie);
  if (error) throw new Error(error);
  const bytes = deflateSync(Movie.encode(movie).finish(), { level: 9 });
  writeFileSync(file + ".svga", bytes);
  console.log(id, sprites.length, "layers", bytes.length, "bytes");
}
