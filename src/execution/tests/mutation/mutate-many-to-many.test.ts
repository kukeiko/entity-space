import { Song, SongBlueprint, SongTag, SongTagBlueprint } from "@entity-space/elements/testing";
import { beforeEach, describe, expect, it } from "vitest";
import { EntityWorkspace } from "../../components/entity-workspace";
import { MutateEntityFn } from "../../mutation/types/mutate-entity-fn.type";
import { TestFacade, TestRepository } from "../../testing";
import { createMetadata } from "../../testing/create-metadata.fn";

describe("mutate many-to-many", () => {
    let facade: TestFacade;
    let repository: TestRepository;
    let workspace: EntityWorkspace;

    beforeEach(() => {
        facade = new TestFacade();
        repository = facade.getTestRepository();
        workspace = facade.getWorkspace();
    });

    it("save() can create many-to-many relations: song.songTags", async () => {
        // arrange
        const metadata = createMetadata(1);
        const song: Song = workspace.from(SongBlueprint).construct({
            id: 0,
            albumId: 1,
            artistId: 2,
            duration: 100,
            metadata,
            name: "foo",
            namespace: "dev",
            songTags: [
                { songId: 0, tagId: "upbeat" },
                { songId: 0, tagId: "trippy" },
            ],
        });

        const expected: Song = workspace.from(SongBlueprint).construct({
            id: 1,
            albumId: 1,
            artistId: 2,
            duration: 100,
            metadata,
            name: "foo",
            namespace: "dev",
            songTags: [
                { songId: 1, tagId: "upbeat" },
                { songId: 1, tagId: "trippy" },
            ],
        });

        const createSong = repository.useMusic().useCreateSong();
        const createSongTag = repository.useMusic().useCreateSongTag();

        // act
        const result = await workspace.in(SongBlueprint).select({ songTags: true }).save(song);
        const actual = result.getNext();

        // assert
        expect(actual).toEqual(expected);
        expect(createSongTag).toHaveBeenCalledAfter(createSong);
        expect(createSong).toHaveBeenCalledTimes(1);
        expect(createSongTag).toHaveBeenCalledTimes(2);
        expect(createSong).toHaveBeenCalledWith<Parameters<MutateEntityFn<SongBlueprint>>>({
            selection: {},
            entity: { ...song, id: expect.anything(), songTags: undefined },
            context: expect.anything(),
        });
        expect(createSongTag).toHaveBeenCalledWith<Parameters<MutateEntityFn<SongTagBlueprint>>>({
            selection: {},
            entity: { songId: 1, tagId: "upbeat" },
            context: expect.anything(),
        });
        expect(createSongTag).toHaveBeenCalledWith<Parameters<MutateEntityFn<SongTagBlueprint>>>({
            selection: {},
            entity: { songId: 1, tagId: "trippy" },
            context: expect.anything(),
        });
    });

    it("save() can create many-to-many relations: songTags.songs", async () => {
        // arrange
        const metadata = createMetadata(1);
        const song: Song = workspace.from(SongBlueprint).construct({
            id: 0,
            albumId: 1,
            artistId: 2,
            duration: 100,
            metadata,
            name: "foo",
            namespace: "dev",
        });

        const songTags: SongTag[] = [
            { songId: 0, tagId: "upbeat", songs: [song] },
            { songId: 0, tagId: "trippy", songs: [song] },
        ];

        const expectedSong: Song = workspace.from(SongBlueprint).construct({
            id: 1,
            albumId: 1,
            artistId: 2,
            duration: 100,
            metadata,
            name: "foo",
            namespace: "dev",
        });

        const expected: SongTag[] = [
            { songId: 1, tagId: "upbeat", songs: [expectedSong] },
            { songId: 1, tagId: "trippy", songs: [expectedSong] },
        ];

        const createSongTag = repository.useMusic().useCreateSongTag();
        const createSong = repository.useMusic().useCreateSong();

        // act
        const result = await workspace.in(SongTagBlueprint).select({ songs: true }).save(songTags);
        const actual = result.getNext();

        // assert
        expect(actual).toEqual(expected);
        expect(createSongTag).toHaveBeenCalledAfter(createSong);
        expect(createSong).toHaveBeenCalledTimes(1);
        expect(createSongTag).toHaveBeenCalledTimes(2);
        expect(createSong).toHaveBeenCalledWith<Parameters<MutateEntityFn<SongBlueprint>>>({
            selection: {},
            entity: {
                id: expect.anything(),
                albumId: 1,
                artistId: 2,
                duration: 100,
                metadata,
                name: "foo",
                namespace: "dev",
                urls: [],
            },
            context: expect.anything(),
        });
        expect(createSongTag).toHaveBeenCalledWith<Parameters<MutateEntityFn<SongTagBlueprint>>>({
            selection: {},
            entity: { songId: 1, tagId: "upbeat" },
            context: expect.anything(),
        });
        expect(createSongTag).toHaveBeenCalledWith<Parameters<MutateEntityFn<SongTagBlueprint>>>({
            selection: {},
            entity: { songId: 1, tagId: "trippy" },
            context: expect.anything(),
        });
    });
});
