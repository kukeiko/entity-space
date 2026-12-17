import { Artist, ArtistBlueprint, Song, SongBlueprint } from "@entity-space/elements/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { EntityWorkspace } from "../../components/entity-workspace";
import { TestFacade, TestRepository } from "../../testing";

describe("get()", () => {
    let facade: TestFacade;
    let repository: TestRepository;
    let workspace: EntityWorkspace;

    beforeEach(() => {
        facade = new TestFacade();
        repository = facade.getTestRepository();
        workspace = facade.getWorkspace();
    });

    it("should expand selection with properties required for hydration", async () => {
        // arrange
        const artists: Artist[] = [
            facade.construct(ArtistBlueprint, { id: 1, namespace: "dev", name: "foo", country: "Austria" }),
            facade.construct(ArtistBlueprint, { id: 2, namespace: "dev", name: "bar", country: "Germany" }),
        ];
        const expected: Artist[] = [
            { ...artists[0], title: "foo (Austria)" },
            { ...artists[1], title: "bar (Germany)" },
        ];
        repository.useMusic().useEntities({ artists });
        // only includes the optional "country" if it is part of the selection
        const loadAllArtists = repository.useMusic().useLoadAllArtists();
        // requires "country", which is not part of the default selection
        const hydrateArtistTitle = repository.useMusic().useHydrateArtistTitle();

        // act
        const actual = await workspace.from(ArtistBlueprint).select({ title: true }).get();

        // assert
        expect(actual).toEqual(expected);
        expect(loadAllArtists).toHaveBeenCalledTimes(1);
        expect(hydrateArtistTitle).toHaveBeenCalledTimes(1);
    });

    it("should expand selection based on criteria", async () => {
        // arrange
        const artists: Artist[] = [
            facade.construct(ArtistBlueprint, { id: 1, namespace: "dev" }),
            facade.construct(ArtistBlueprint, { id: 2, namespace: "dev" }),
        ];
        const songs: Song[] = [
            facade.construct(SongBlueprint, { id: 10, namespace: "dev", artistId: 1, name: "foo" }),
            facade.construct(SongBlueprint, { id: 20, namespace: "dev", artistId: 2, name: "bar" }),
        ];
        const expected: Artist[] = [{ ...artists[0], songs: [{ ...songs[0] }] }];
        repository.useMusic().useEntities({ artists, songs });
        repository.useMusic().useLoadAllArtistsJoinSongs();

        // act
        const actual = await workspace
            .from(ArtistBlueprint)
            .where({ songs: { name: "foo" } })
            .get();

        // assert
        expect(actual).toEqual(expected);
    });
});
