import {
    Album,
    AlbumBlueprint,
    Artist,
    ArtistBlueprint,
    Song,
    SongBlueprint,
    Tag,
    TagBlueprint,
} from "@entity-space/elements/testing";
import { beforeEach, describe, it } from "vitest";
import { EntityWorkspace } from "../../entity-workspace";
import { TestFacade, TestRepository } from "../../testing";

describe("mutation-v4 playground", () => {
    let facade: TestFacade;
    let repository: TestRepository;
    let workspace: EntityWorkspace;

    beforeEach(() => {
        facade = new TestFacade();
        repository = facade.getTestRepository();
        workspace = facade.getWorkspace();
    });

    const song = (name: string, patch: Partial<Song> = {}): Song =>
        facade.construct(SongBlueprint, { namespace: "dev", name, ...patch });
    const artist = (name: string, patch: Partial<Artist> = {}): Artist =>
        facade.construct(ArtistBlueprint, { namespace: "dev", name, ...patch });
    const album = (name: string, patch: Partial<Album> = {}): Album =>
        facade.construct(AlbumBlueprint, { namespace: "dev", name, ...patch });
    const tag = (name: string, patch: Partial<Tag> = {}): Tag => facade.construct(TagBlueprint, { name, ...patch });

    it("does things", async () => {
        const next: Artist[] = [artist("foo", { songs: [song("foo-0")] })];
        repository.useMusic().useCreateArtist();
        repository.useMusic().useCreateSong();
        const saved = await workspace.in(ArtistBlueprint).select({ songs: true }).save(next, []);

        console.log(saved);
    });
});
