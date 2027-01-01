import {expect, test} from 'bun:test';
import {StudioProtocolInternals} from '@remotion/studio-protocol';
import type {ElementInstallRequest} from '@remotion/studio-shared';
import {makeCompositionDragData} from '../components/composition-drag-data';
import {subscribeToElementInstallRequests} from '../components/element-install-request';
import {handleDrop} from '../components/handle-drop';
import {canDropEventIntoTimelineTrack} from '../components/Timeline/use-timeline-asset-drop';

const makeDragEvent = ({
	types,
	data = {},
}: {
	readonly types: readonly string[];
	readonly data?: Readonly<Record<string, string>>;
}): DragEvent => {
	return {
		dataTransfer: {
			types,
			getData: (mimeType: string) => data[mimeType] ?? '',
		},
	} as unknown as DragEvent;
};

test('excludes Element drags from Track drops and installs them into the composition', async () => {
	const elementDrag = StudioProtocolInternals.makeDragData({
		type: 'element',
		dependencies: [],
		dimensions: null,
		displayName: 'Lower Third',
		durationInFrames: 90,
		slug: 'lower-third',
		sourceCode: 'export const LowerThird = () => null;',
	});

	// Browsers hide drag payloads during dragover and only expose MIME types.
	const dragOverEvent = makeDragEvent({
		types: [elementDrag.mimeType],
	});
	expect(canDropEventIntoTimelineTrack(dragOverEvent)).toBe(false);

	const dropEvent = makeDragEvent({
		types: [elementDrag.mimeType],
		data: {[elementDrag.mimeType]: elementDrag.payload},
	});
	expect(canDropEventIntoTimelineTrack(dropEvent)).toBe(false);

	// Safari cross-origin Element drags only expose text/plain.
	const safariDropEvent = makeDragEvent({
		types: ['text/plain'],
		data: {'text/plain': elementDrag.payload},
	});
	expect(canDropEventIntoTimelineTrack(safariDropEvent)).toBe(false);

	const requests: ElementInstallRequest[] = [];
	const unsubscribe = subscribeToElementInstallRequests((request) => {
		requests.push(request);
	});
	try {
		await handleDrop({
			insert: canDropEventIntoTimelineTrack(dropEvent)
				? async () => true
				: null,
			chooseSvgImportMode: async () => 'image',
			compositionFile: 'src/Composition.tsx',
			compositionId: 'Main',
			destinationDimensions: {width: 1920, height: 1080},
			dropPosition: {centerX: 960, centerY: 540},
			event: dropEvent,
			fps: 30,
			from: 120,
			localFiles: null,
			preferCompositionStart: false,
		});
	} finally {
		unsubscribe();
	}

	expect(requests).toHaveLength(1);
	expect(requests[0].from).toBe(120);
	expect(requests[0].element.slug).toBe('lower-third');
});

test('keeps Track drops disabled for compositions and enabled for components, assets, and media', () => {
	const compositionDrag = makeCompositionDragData({
		compositionFile: 'src/Root.tsx',
		supportsTiming: true,
		supportsLayout: true,
		compositionId: 'Comp',
		width: 1920,
		height: 1080,
		durationInFrames: 150,
	});
	expect(
		canDropEventIntoTimelineTrack(
			makeDragEvent({types: [compositionDrag.mimeType]}),
		),
	).toBe(false);

	const componentDrag = StudioProtocolInternals.makeDragData({
		type: 'component',
		supportsTiming: true,
		componentName: 'Circle',
		importName: 'Circle',
		importPath: '@remotion/shapes',
		props: [],
	});
	expect(
		canDropEventIntoTimelineTrack(
			makeDragEvent({types: [componentDrag.mimeType]}),
		),
	).toBe(true);

	const assetDrag = StudioProtocolInternals.makeDragData({
		type: 'asset',
		assetPath: 'clip.mp4',
		width: 1920,
		height: 1080,
		durationInSeconds: 5,
	});
	expect(
		canDropEventIntoTimelineTrack(makeDragEvent({types: [assetDrag.mimeType]})),
	).toBe(true);

	const sfxDrag = StudioProtocolInternals.makeDragData({
		type: 'sfx',
		name: 'Whip',
		url: 'https://remotion.media/whip.wav',
	});
	expect(
		canDropEventIntoTimelineTrack(makeDragEvent({types: [sfxDrag.mimeType]})),
	).toBe(true);

	expect(canDropEventIntoTimelineTrack(makeDragEvent({types: ['Files']}))).toBe(
		true,
	);
	expect(
		canDropEventIntoTimelineTrack(
			makeDragEvent({
				types: ['text/uri-list', 'text/plain'],
				data: {'text/plain': 'https://example.com/clip.mp4'},
			}),
		),
	).toBe(true);
});
