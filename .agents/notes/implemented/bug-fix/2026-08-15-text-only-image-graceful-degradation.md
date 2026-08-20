# Agent Note: Graceful degradation for images on text-only routes

Status: implemented

English | [中文](2026-08-15-text-only-image-graceful-degradation.zh.md)

## Problem

A durable image in a session prevented selection of a text-only model, and both production text-only adapters rejected requests containing an image. A user who selected the default DeepSeek route could not continue the session or receive an honest explanation that the model could not inspect the attachment. The host-side modality lock also coupled prompt persistence to provider capabilities even though the durable image remains valid independently of the route that handles a turn.

## Decision

The host validates and persists image prompts independently of model modality, and model selection never refuses a text-only route because pending or historical messages contain images. This supersedes the archived [atomic image-admission decision](../../archived/bug-fix/2026-07-29-atomic-web-image-admission.md).

Provider adapters own the request projection. Pi-AI sends native image content when the selected model declares image input; on a text-only model it replaces image blocks with one model-facing text note per content array. The DeepSeek serializer omits image blocks and appends an equivalent note to user and tool-result text. Each note states that an image was attached but is unavailable to the model and asks for an honest limitation response. The projection is deterministic from the durable content blocks, so the session log and attachment store remain sufficient to reconstruct the request.

The durable image stays in the session and remains available to a later visual-capable route. Text-only degradation changes only the current provider request; it never rewrites or removes message content.

## Verification

Host tests select a text-only model while durable and pending images remain. DeepSeek and Pi-AI adapter tests cover the explicit note, mixed text-and-image content, tool-result images, native visual conversion, and missing attachment-service failures on visual routes.

## Alternatives considered

**Reject the image before persistence.** This gives immediate modality feedback but ties a durable user message to one selected route and prevents a later model switch from recovering the original image.

**Keep adapter-level `UNSUPPORTED_CONTENT` failures.** This preserves every content block but strands the turn after persistence and gives the model no opportunity to explain the limitation.

**Silently omit image blocks.** The request would succeed, but the model could answer as if no attachment existed. The explicit note preserves the relevant fact without claiming access to the pixels.

## Consequences

Sessions can move freely between visual and text-only routes, and a text-only model can respond without a provider error. The text-only response cannot analyze the image and consumes tokens for the appended note. Provider-specific notes must remain semantically aligned so route changes do not alter the claimed limitation.
