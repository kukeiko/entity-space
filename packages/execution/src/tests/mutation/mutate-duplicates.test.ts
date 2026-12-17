import { Artist, ArtistBlueprint, Song, SongBlueprint } from "@entity-space/elements/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { EntityWorkspace } from "../../components/entity-workspace";
import { MutateEntityFn } from "../../mutation/types/mutate-entity-fn.type";
import { TestFacade, TestRepository } from "../../testing";
import { createMetadata } from "../../testing/create-metadata.fn";

describe("mutate duplicates", () => {
    let facade: TestFacade;
    let repository: TestRepository;
    let workspace: EntityWorkspace;

    beforeEach(() => {
        facade = new TestFacade();
        repository = facade.getTestRepository();
        workspace = facade.getWorkspace();
    });

    it("delete() does not delete the same root entity twice", async () => {
        // arrange
        const artists: Artist[] = [
            facade.construct(ArtistBlueprint, { id: 1, namespace: "dev" }),
            facade.construct(ArtistBlueprint, { id: 1, namespace: "dev" }),
        ];

        const deleteArtist = repository.useMusic().useDeleteArtist();

        // act
        const result = await workspace.in(ArtistBlueprint).delete(artists);
        const next = result.getNext();
        const previous = result.getPrevious();

        // assert
        expect(next).toEqual([]);
        expect(previous).toEqual([]);
        expect(deleteArtist).toHaveBeenCalledTimes(1);
    });

    it("save() does not create the same entity twice", async () => {
        // arrange
        const artist: Artist = facade.construct(ArtistBlueprint, { name: "foo", namespace: "dev" });
        const songA: Song = facade.construct(SongBlueprint, { artist, namespace: "dev" });
        const songB: Song = facade.construct(SongBlueprint, { artist, namespace: "dev" });
        const songs: Song[] = [{ ...songA }, { ...songB }];

        const dispatchedSongA: Song = { ...songA, id: -2, artistId: 1, artist: undefined };
        const dispatchedSongB: Song = { ...songB, id: -3, artistId: 1, artist: undefined };

        const expected: Song[] = [
            { ...songA, id: 1, artistId: 1 },
            { ...songB, id: 2, artistId: 1 },
        ];

        const createSong = repository.useMusic().useCreateSong();
        const createArtist = repository.useMusic().useCreateArtist();

        // act
        const result = await workspace.in(SongBlueprint).select({ artist: true }).save(songs);
        const actual = result.getNext();

        // assert
        expect(actual).toMatchObject([
            { id: expected[0].id, artistId: expected[0].artistId, artist: { id: 1, name: "foo" } },
            { id: expected[1].id, artistId: expected[1].artistId, artist: { id: 1, name: "foo" } },
        ]);
        expect(actual[0].artist).toBe(actual[1].artist);
        expect(createSong).toHaveBeenCalledAfter(createArtist);
        expect(createSong).toHaveBeenCalledTimes(2);
        expect(createArtist).toHaveBeenCalledTimes(1);
        expect(createSong).toHaveBeenCalledWith<Parameters<MutateEntityFn<SongBlueprint>>>({
            selection: {},
            entity: { ...dispatchedSongA },
            context: expect.anything(),
        });
        expect(createSong).toHaveBeenCalledWith<Parameters<MutateEntityFn<SongBlueprint>>>({
            selection: {},
            entity: { ...dispatchedSongB },
            context: expect.anything(),
        });
    });

    describe("save() does not update the same entity twice", () => {
        it("without previous entities", async () => {
            // arrange
            const metadata = createMetadata(1);

            const artist: Artist = {
                ...facade.constructDefault(ArtistBlueprint),
                id: 1,
                metadata,
                namespace: "dev",
            };

            const songs: Song[] = [
                {
                    ...facade.constructDefault(SongBlueprint),
                    id: 1,
                    artistId: 1,
                    artist,
                    metadata,
                    namespace: "dev",
                },
                {
                    ...facade.constructDefault(SongBlueprint),
                    id: 2,
                    artistId: 1,
                    artist,
                    metadata,
                    namespace: "dev",
                },
            ];

            const updateSong = repository.useMusic().useUpdateSong();
            const updateArtist = repository.useMusic().useUpdateArtist();

            // act
            await workspace.in(SongBlueprint).select({ artist: true }).save(songs);

            // assert
            expect(updateSong).toHaveBeenCalledAfter(updateArtist);
            expect(updateSong).toHaveBeenCalledTimes(2);
            expect(updateArtist).toHaveBeenCalledTimes(1);
        });

        it("with previous entities", async () => {
            // arrange
            const metadata = createMetadata(1);

            const artist: Artist = {
                ...facade.constructDefault(ArtistBlueprint),
                id: 1,
                metadata,
                namespace: "dev",
            };

            const songs: Song[] = [
                {
                    ...facade.constructDefault(SongBlueprint),
                    id: 1,
                    artistId: 1,
                    artist,
                    metadata,
                    namespace: "dev",
                },
                {
                    ...facade.constructDefault(SongBlueprint),
                    id: 2,
                    artistId: 1,
                    artist,
                    metadata,
                    namespace: "dev",
                },
            ];

            const updatedArtist = structuredClone(artist);
            const updatedSongs = structuredClone(songs);

            updatedArtist.name = "updated";

            for (const song of updatedSongs) {
                song.artist = updatedArtist;
                song.name = "updated";
            }

            const updateSong = repository.useMusic().useUpdateSong();
            const updateArtist = repository.useMusic().useUpdateArtist();

            // act
            await workspace.in(SongBlueprint).select({ artist: true }).save(updatedSongs, songs);

            // assert
            expect(updateSong).toHaveBeenCalledAfter(updateArtist);
            expect(updateSong).toHaveBeenCalledTimes(2);
            expect(updateArtist).toHaveBeenCalledTimes(1);
        });
    });
});
