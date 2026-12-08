/*
<media-theme-optiflowz-theme>
  <video
    slot="media"
    src="https://stream.mux.com/fXNzVtmtWuyz00xnSrJg4OJH6PyNo6D02UzmgeKGkP5YQ/high.mp4"
  ></video>
</media-theme-optiflowz-theme>
*/

import 'media-chrome';
import { globalThis } from 'media-chrome/dist/utils/server-safe-globals.js';
import { MediaThemeElement } from 'media-chrome/dist/media-theme-element.js';
import 'media-chrome/dist/menu/index.js';
import '../../captionLanguageMenu';

const playPath = 'M7.54553 13.4287V10.5713C7.54553 8.74427 7.54553 7.83075 7.92908 7.30433C8.2636 6.84521 8.77757 6.54999 9.34271 6.49239C9.99067 6.42633 10.7798 6.88663 12.3579 7.80722L14.8071 9.23591C16.3642 10.1442 17.1428 10.5984 17.4048 11.1898C17.6334 11.7057 17.6334 12.2943 17.4048 12.8102C17.1428 13.4016 16.3642 13.8558 14.8071 14.7641L12.3579 16.1928L12.3579 16.1928C10.7798 17.1134 9.99067 17.5737 9.34271 17.5076C8.77757 17.45 8.2636 17.1548 7.92908 16.6957C7.54553 16.1693 7.54553 15.2557 7.54553 13.4287Z';
const pauseLeftPath = 'M7 16V8C7 7.44772 7.44772 7 8 7H9C9.55228 7 10 7.44772 10 8V16C10 16.5523 9.55228 17 9 17H8C7.44772 17 7 16.5523 7 16Z';
const pauseRightPath = 'M14 16V8C14 7.44772 14.4477 7 15 7H16C16.5523 7 17 7.44772 17 8V16C17 16.5523 16.5523 17 16 17H15C14.4477 17 14 16.5523 14 16Z';
const template = globalThis.document?.createElement?.('template');
if (template) {
  template.innerHTML = String.raw/*html*/`
    <!-- Optiflowz Theme -->
    <style>
  player-caption-language-menu:not([mediasubtitleslist]) { display: none; }

  /* Visual pins sit behind the seek track; their hit targets and popup stay above it. */
  .video-note-pins { position: absolute; height: 0; z-index: 1; pointer-events: none; }
  .video-note-pin { position: absolute; bottom: -3px; width: 7px; height: 13px; background: var(--note-color); border-radius: 5px 5px 1px 1px; transform: translateX(-50%); transition: height 150ms ease; }
  .video-note-pin[data-active=true] { height: 19px; }
  .video-note-markers { position: absolute; height: 0; z-index: 4; pointer-events: none; color: var(--text1); font: 14px/1.4 var(--media-font-family); }
  .video-note-markers button { font: inherit; color: inherit; cursor: pointer; }
  .video-note-markers button:focus-visible { outline: 2px solid var(--accentBlue3); outline-offset: 3px; }
  .video-note-marker { position: absolute; bottom: 0; width: 22px; height: 24px; padding: 0; border: 0; background: transparent; transform: translateX(-50%); pointer-events: auto; display: flex; align-items: flex-end; justify-content: center; }
  .video-note-popup { position: absolute; bottom: 36px; box-sizing: border-box; pointer-events: auto; padding: 28px 20px 14px; border: 1px solid var(--border1); border-radius: 20px; background: var(--background1); opacity: 0; transform: translateY(6px); pointer-events: none; transition: opacity 180ms ease, transform 180ms ease; }
  .video-note-popup[data-open=true] { opacity: 1; transform: translateY(0); pointer-events: auto; }
  /* Bridge the gap so the pointer can travel from the pin to the card. */
  .video-note-popup::before { content: ''; position: absolute; top: 100%; left: 0; width: 100%; height: 36px; }
  .video-note-popup::after { content: ''; position: absolute; bottom: -7px; left: var(--note-arrow-left); width: 12px; height: 12px; background: var(--background1); border-right: 1px solid var(--border1); border-bottom: 1px solid var(--border1); transform: rotate(45deg); }
  .video-note-popup .note-popup-icon { position: absolute; top: -9px; left: 12px; display: flex; color: var(--note-color); }
  .video-note-popup .note-popup-icon svg { width: 32px; height: 32px; }
  .video-note-popup .note-popup-icon path { fill: currentColor; }
  .video-note-popup svg { width: 19px; height: 19px; flex-shrink: 0; }
  .video-note-popup h3 { margin: 0 0 6px; font-size: 15px; font-weight: 600; line-height: 1.35; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; color: var(--text1); }
  .video-note-popup p { margin: 0; font-size: 14px; color: var(--text2); line-height: 1.4; white-space: pre-wrap; overflow-wrap: anywhere; max-height: 5.6em; overflow: auto; }
  .video-note-popup button { border: 0; border-radius: 8px; background: transparent; padding: 5px; display: inline-flex; align-items: center; justify-content: center; }
  .video-note-popup button:hover { background: var(--background2); }
  .video-note-popup footer { position: relative; display: flex; justify-content: flex-end; gap: 8px; margin-top: 10px; color: var(--note-color); }
  .video-note-popup .note-delete { color: var(--accentRed3); }
  @media (prefers-reduced-motion: reduce) { .video-note-pin, .video-note-popup { transition: none; } }

      :host {
        --_primary-color: var(--media-primary-color, var(--text1));
        --_secondary-color: var(--media-secondary-color, transparent);
        --_accent-color: var(--media-accent-color, var(--text1));
        --media-object-fit: contain;
      }

      @media (max-width: 1075px) {
        media-theater-mode-button { display: none !important; }
      }
      :host(:not([theateravailable])) media-theater-mode-button,
      :host([compact]) media-theater-mode-button {
        display: none !important;
      }

      @media (max-width: 500px) {
        :host([compact]) media-controller {
          pointer-events: none;
        }

        :host([compact]) media-controller > :not([slot='media']):not([slot='poster']) {
          display: none !important;
        }
      }

      .fullscreen-chapters {
        position: fixed; inset: 12px 12px 12px auto; margin: 0; box-sizing: border-box;
        width: min(380px, calc(100% - 24px)); height: calc(100% - 24px); max-height: none;
        padding: 12px; border: 0; border-radius: 16px; background: var(--player-glass-menu);
        color: var(--borderWhite); backdrop-filter: blur(22px); overflow: hidden;
        font: 400 15px/1.4 var(--media-font-family, sans-serif);
      }
      .fullscreen-chapters[open] {
        display: flex; flex-direction: column;
        animation: chapter-panel-in 220ms cubic-bezier(.2,.8,.2,1) both;
      }
      @keyframes chapter-panel-in {
        from { transform: translateX(calc(100% + 12px)); }
        to { transform: translateX(0); }
      }
      @media (prefers-reduced-motion: reduce) {
        .fullscreen-chapters[open] { animation: none; }
      }
      .chapter-panel-heading { display: flex; flex: none; align-items: center; justify-content: space-between; padding: 0 4px 8px; font-size: 18px; }
      .fullscreen-chapters button { background: transparent; color: inherit; font: inherit; border: 0; border-radius: 8px; cursor: pointer; }
      .chapter-panel-heading button { width: 40px; height: 40px; font-size: 24px; }
      .chapter-panel-list { flex: 1; min-height: 0; overflow-y: auto; overscroll-behavior: contain; }
      .chapter-panel-list button {
        display: grid; grid-template-columns: minmax(0, 30%) minmax(0, 1fr); align-items: center; gap: 12px;
        width: 100%; height: auto; box-sizing: border-box; text-align: start; padding: 8px; line-height: 1.4;
      }
      .chapter-panel-list img { display: block; width: 100%; aspect-ratio: 16 / 9; object-fit: cover; border-radius: 6px; }
      .chapter-panel-list strong { display: block; white-space: normal; overflow-wrap: anywhere; font-weight: 600; }
      .chapter-panel-list time { display: block; margin-top: 3px; font-size: 13px; font-variant-numeric: tabular-nums; }
      .fullscreen-chapters button:hover, .fullscreen-chapters button[aria-current] { background: var(--media-control-hover-background); }
      .fullscreen-chapters button:focus-visible { outline: 2px solid currentColor; outline-offset: -2px; }
      .displayNone{
        display: none !important;
      }

      media-controller {
        position: relative;
        --base: 18px;
        --player-glass-filter: blur(16px) saturate(125%);
        --player-glass-surface: color-mix(in srgb, var(--background1) 54%, transparent);
        --player-glass-menu: color-mix(in srgb, var(--background1) 72%, transparent);
        --player-controls-ease: cubic-bezier(0, 0, .2, 1);
        --player-controls-enter: 140ms;
        --player-controls-exit: 210ms;
        --media-control-transition-in: opacity var(--player-controls-enter) var(--player-controls-ease);
        --media-control-transition-out: opacity var(--player-controls-exit) var(--player-controls-ease);
        overflow: hidden;

        --media-control-hover-background: color-mix(in srgb, var(--borderWhite) 10%, transparent);
        --media-tooltip-background: color-mix(in srgb, var(--background1) 50%, transparent);
        --media-text-content-height: 1.2;
        --media-tooltip-padding: .7em 1em;
        --media-tooltip-distance: 8px;
        --media-tooltip-container-margin: 18px;

        font-size: calc(0.75 * var(--base));
    font-family: var(--font-outfit), Arial, sans-serif;
    --media-font-family: var(--font-outfit), Arial, sans-serif;
        -webkit-font-smoothing: antialiased;

        --media-primary-color: var(--text1);
        --media-secondary-color: transparent;
        --media-menu-background: color-mix(in srgb, var(--background4) 60%, transparent);
        --media-text-color: var(--_primary-color);
        --media-control-hover-background: var(--media-secondary-color);

        --media-range-track-height: calc(0.2 * var(--base));
        --media-range-chapter-gap: calc(0.1 * var(--base));
        --media-range-thumb-height: calc(0.3 * var(--base));
        --media-range-thumb-width: calc(0.3 * var(--base));
        --media-range-thumb-border-radius: var(--base);
        --media-range-segments-gap: 4px;

        --media-control-height: calc(2 * var(--base));
      }

      /* Let Media Chrome own visibility for mouse, touch, pause and keyboard. */
      :is(media-control-bar, media-time-range, .video-note-pins, .video-note-markers) {
        --player-bar-motion: opacity var(--player-bar-speed) var(--player-controls-ease),
          translate var(--player-bar-speed) var(--player-controls-ease),
          scale var(--player-bar-speed) var(--player-controls-ease),
          filter var(--player-bar-speed) var(--player-controls-ease);
        --player-bar-speed: var(--player-controls-enter);
        --media-control-transition-in: var(--player-bar-motion);
        --media-control-transition-out: var(--player-bar-motion);
        transform-origin: bottom center;
      }
      @media (prefers-reduced-motion: no-preference) {
        media-controller[userinactive]:not([mediapaused], [mediaisairplaying], [mediaiscasting], [audio]) > :is(media-control-bar, media-time-range, .video-note-pins, .video-note-markers) {
          --player-bar-speed: var(--player-controls-exit);
          translate: 0 4px;
          scale: .95;
          filter: blur(8px);
          pointer-events: none;
        }
      }
      @media (prefers-reduced-motion: reduce) {
        media-controller, :is(media-control-bar, media-time-range, .video-note-pins, .video-note-markers) {
          --media-control-transition-in: none;
          --media-control-transition-out: none;
        }
      }

      ::slotted([slot='media']),
      ::slotted(video),
      ::slotted(mux-player) {
        width: 100%;
        height: 100%;
        max-width: 100%;
        max-height: 100%;
        object-fit: var(--media-object-fit, contain) !important;
      }

      @supports (-moz-appearance: none) {
        media-controller {
          height: 100%;
          min-height: 0;
        }

        ::slotted([slot='media']),
        ::slotted(video),
        ::slotted(mux-player) {
          min-height: 0;
          max-height: 100%;
        }
      }

      media-controller[breakpointmd] {
        --base: 20px;
      }

      /* The biggest size controller is tied to going fullscreen
          instead of a player width. */
      media-controller[mediaisfullscreen] {
        --base: 26px;
      }

      .media-button {
        --media-control-hover-background: color-mix(in srgb, var(--borderWhite) 10%, transparent);
        --media-text-content-height: 1.2;
        --media-tooltip-padding: .7em 1em;
        --media-tooltip-distance: 8px;
        --media-tooltip-container-margin: 18px;
        --media-text-content-height: 1.2;
        position: relative;
        padding: 0;
        transition: opacity 0.1s cubic-bezier(0.4, 0, 1, 1);
      }

      .media-button svg {
        fill: none;
        stroke: var(--_primary-color);
        stroke-width: 1;
        stroke-linecap: 'round';
        stroke-linejoin: 'round';
      }

      svg .svg-shadow {
        stroke: var(--background1);
        stroke-opacity: 0.15;
        stroke-width: 2px;
        fill: none;
      }

      .center {
        display: flex;
        align-items: center;
        justify-content: center;
        gap: calc(0.75 * var(--base));
      }

      .playback-feedback-layer {
        position: absolute;
        inset: 0;
        display: grid;
        place-items: center;
        pointer-events: none;
        --feedback-easing: ease-out;
      }
      .playback-feedback {
        display: none;
        position: absolute;
        pointer-events: none;
        width: calc(3 * var(--base));
        height: calc(3 * var(--base));
        place-items: center;
        border-radius: 50%;
        color: var(--borderWhite);
      }
      .playback-feedback svg { width: 55%; height: 55%; fill: currentColor; }
      media-controller[breakpointlg][mediahasplayed]:not([mediapaused], [mediaended]) .feedback-play,
      media-controller[breakpointlg][mediahasplayed][mediapaused]:not([mediaended]) .feedback-pause {
        display: grid;
        background: var(--player-glass-surface);
        animation: playback-feedback 480ms var(--feedback-easing, ease-out) both;
      }
      @keyframes playback-feedback {
        0% { opacity: 0; }
        15%, 62% { opacity: 1; }
        100% { opacity: 0; }
      }
      @media (prefers-reduced-motion: reduce) {
        .playback-feedback-layer {
          --feedback-easing: steps(1, start);
        }
      }

      .center media-play-button,
      .center media-seek-backward-button,
      .center media-seek-forward-button{
        display: flex;
        align-items: center;
        justify-content: center;
        gap: calc(0.1 * var(--base));
        background-color: var(--player-glass-surface);
        -webkit-backdrop-filter: var(--player-glass-filter);
        backdrop-filter: var(--player-glass-filter);
        border-radius: 9999px;
        border: 0;
        margin-bottom: calc(1.5 * var(--base));
      }

      .center media-play-button{
        padding: calc(0.65 * var(--base));
      }

      .center media-seek-backward-button,
      .center media-seek-forward-button{
        width: calc(2.25 * var(--base));
        height: calc(2.25 * var(--base));
        min-width: calc(2.25 * var(--base));
        min-height: calc(2.25 * var(--base));
        padding: calc(0.4 * var(--base));
        border-radius: 50%;
        flex: 0 0 calc(2.25 * var(--base));
      }

      media-controller[breakpointlg] .center media-play-button,
      media-controller[breakpointlg] .center media-seek-backward-button,
      media-controller[breakpointlg] .center media-seek-forward-button{
        display: none;
      }

      .center media-play-button svg{
        width: calc(2.05 * var(--base));
        height: calc(2.05 * var(--base));
      }

      .center media-seek-backward-button svg,
      .center media-seek-forward-button svg{
        width: calc(1.2 * var(--base));
        height: calc(1.2 * var(--base));
      }

      media-play-button svg path{
        fill: var(--text1);
        stroke: none;
      }

      .center media-seek-backward-button svg path,
      .center media-seek-forward-button svg path,
      .center media-seek-backward-button svg text,
      .center media-seek-forward-button svg text{
        fill: none;
        stroke: var(--text1);
        stroke-width: 1.8;
      }

      .center media-seek-backward-button svg text,
      .center media-seek-forward-button svg text{
        fill: var(--text1);
        stroke: none;
        font-size: 6px;
        font-weight: 700;
    font-family: var(--font-outfit), Arial, sans-serif;
      }
    </style>

    <media-controller
      id="media-controller"
      breakpoints="sm:384 md:480 lg:705 xl:768 xxl:1075"
      defaultsubtitles="{{defaultsubtitles}}"
      defaultduration="{{defaultduration}}"
      gesturesdisabled="{{disabled}}"
      hotkeys="{{hotkeys}}"
      nohotkeys="{{nohotkeys}}"
      defaultstreamtype="{{streamtype ?? 'on-demand'}}"
    >
      <slot name="media" slot="media"></slot>
      <slot name="poster" slot="poster"></slot>
      <slot name="centered-chrome" slot="centered-chrome"></slot>
      <dialog slot="dialog" class="fullscreen-chapters" aria-label="{{chapterslabel}}">
        <div class="chapter-panel-heading"><strong>{{chapterslabel}}</strong><button type="button" aria-label="{{closelabel}}">×</button></div>
        <div class="chapter-panel-list"></div>
      </dialog>
      <media-error-dialog slot="dialog"></media-error-dialog>

      <div class="center" slot="centered-chrome">
        <media-seek-backward-button seekoffset="10"></media-seek-backward-button>
        <media-play-button mediapaused>
          <svg slot="icon" viewBox="0 0 24 24">
            <!-- <use class="svg-shadow" xlink:href="#icon-play"></use> -->
            <g>
              <path id="icon-play" d="${playPath}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
            </g>
            <g id="icon-pause">
              <path id="pause-left" d="${pauseLeftPath}" stroke="var(--borderWhite)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              <path id="pause-right" d="${pauseRightPath}" stroke="var(--borderWhite)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
            </g>
          </svg>
        </media-play-button>
        <media-seek-forward-button seekoffset="10"></media-seek-forward-button>
      </div>

      <div slot="centered-chrome" class="playback-feedback-layer" noautohide aria-hidden="true">
          <span class="playback-feedback feedback-play" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="${playPath}"/></svg>
          </span>
          <span class="playback-feedback feedback-pause" aria-hidden="true">
            <svg viewBox="0 0 24 24"><path d="${pauseLeftPath}"/><path d="${pauseRightPath}"/></svg>
          </span>
      </div>

      <div class="media-gradient-top"></div>
      <media-text-display class="topTitle" slot="top-chrome">
        <p>{{videotitlee ?? ''}}</p>
        <span>
          <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
            <path d="M12 8V8.5M12 12V16M12 21C16.9706 21 21 16.9706 21 12C21 7.02944 16.9706 3 12 3C7.02944 3 3 7.02944 3 12C3 16.9706 7.02944 21 12 21Z" stroke="var(--borderWhite)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
          </svg>
          <div class="popup">
            Content available on this platform may be subject to third-party rights. Please do not copy, download, or redistribute any material unless you have permission from the relevant rights holder.
          </div>
        </span>
      </media-text-display>

      <!-- Controls Gradient -->
      <style>
        .topTitle {
          position: absolute;
          top: calc(0.3 * var(--base));
          left: 0;
          font-size: calc(0.85 * var(--base));
          font-weight: 500;
          width: 100%;
          z-index: 1;
          display: none;
          align-items: center;
          justify-content: flex-start;
          margin-left: calc(0.5 * var(--base));
        }

        .topTitle p{
          pointer-events: none;
          margin: 0;
        }

        .topTitle > span {
          display: flex;
          align-items: center;
          justify-content: center;
          margin-left: 5px;
        }

        .popup {
          position: absolute;
          top: calc(2 * var(--base));
          left: 0;
          max-width: calc(100% - 2.5 * var(--base));
          width: calc(35 * var(--base));
    font-family: var(--font-outfit), Arial, sans-serif;
          padding: calc(0.75 * var(--base));
          border-radius:  calc(0.75 * var(--base));
          background-color: var(--player-glass-menu);
          -webkit-backdrop-filter: var(--player-glass-filter);
          backdrop-filter: var(--player-glass-filter);
          will-change: transform, opacity, height;
          border: 0;
          font-size: calc(0.8 * var(--base));
          text-align: left;
          opacity: 0;
          pointer-events: none;
          will-change: transform;
          transform: translateY(-5px);
          transition: opacity .24s ease, transform .24s ease;
        }

        .topTitle > span:hover .popup {
          opacity: 1;
          transform: translateY(0);
        }

        .popup span {
          color: var(--accentOrange);
        }

        media-controller[breakpointlg] .topTitle {
          display: flex;
        }

        .media-gradient-top{
          position: absolute;
          top: 0;
          width: 100%;
          height: calc(4.5 * var(--base));
          pointer-events: none;
          display: none;
        }

        media-controller[breakpointlg] .media-gradient-top {
          display: block;
        }

        .media-gradient-top::before {
          content: '';
          --gradient-steps: transparent 0%, color-mix(in srgb, var(--background1) 1.3%, transparent) 8.1%, color-mix(in srgb, var(--background1) 4.9%, transparent) 15.5%,
            color-mix(in srgb, var(--background1) 10.4%, transparent) 22.5%, color-mix(in srgb, var(--background1) 17.5%, transparent) 29%, color-mix(in srgb, var(--background1) 25.9%, transparent) 35.3%, color-mix(in srgb, var(--background1) 35.2%, transparent) 41.2%,
            color-mix(in srgb, var(--background1) 45%, transparent) 47.1%, color-mix(in srgb, var(--background1) 55%, transparent) 52.9%, color-mix(in srgb, var(--background1) 64.8%, transparent) 58.8%, color-mix(in srgb, var(--background1) 74.1%, transparent) 64.7%,
            color-mix(in srgb, var(--background1) 82.5%, transparent) 71%, color-mix(in srgb, var(--background1) 89.6%, transparent) 77.5%, color-mix(in srgb, var(--background1) 95.1%, transparent) 84.5%, color-mix(in srgb, var(--background1) 98.7%, transparent) 91.9%,
            var(--background1) 100%;

          position: absolute;
          inset: 0;
          opacity: 0.52;
          background: linear-gradient(to top, var(--gradient-steps));
        }

        .media-gradient-bottom {
          position: absolute;
          bottom: 0;
          width: 100%;
          height: calc(8 * var(--base));
          pointer-events: none;
        }

        .media-gradient-bottom::before {
          content: '';
          --gradient-steps: transparent 0%, color-mix(in srgb, var(--background1) 1.3%, transparent) 8.1%, color-mix(in srgb, var(--background1) 4.9%, transparent) 15.5%,
            color-mix(in srgb, var(--background1) 10.4%, transparent) 22.5%, color-mix(in srgb, var(--background1) 17.5%, transparent) 29%, color-mix(in srgb, var(--background1) 25.9%, transparent) 35.3%, color-mix(in srgb, var(--background1) 35.2%, transparent) 41.2%,
            color-mix(in srgb, var(--background1) 45%, transparent) 47.1%, color-mix(in srgb, var(--background1) 55%, transparent) 52.9%, color-mix(in srgb, var(--background1) 64.8%, transparent) 58.8%, color-mix(in srgb, var(--background1) 74.1%, transparent) 64.7%,
            color-mix(in srgb, var(--background1) 82.5%, transparent) 71%, color-mix(in srgb, var(--background1) 89.6%, transparent) 77.5%, color-mix(in srgb, var(--background1) 95.1%, transparent) 84.5%, color-mix(in srgb, var(--background1) 98.7%, transparent) 91.9%,
            var(--background1) 100%;

          position: absolute;
          inset: 0;
          opacity: 0.5;
          background: linear-gradient(to bottom, var(--gradient-steps));
        }
      </style>
      <div class="media-gradient-bottom"></div>

      <!-- Time Range / Progress Bar -->
        <style>
          media-time-range {
              position: absolute;
              /* Keep the seek preview above the custom caption overlay. */
              z-index: 2;
              bottom: calc(2.1 * var(--base));
              left: calc(0.25 * var(--base));
              height: calc(2 * var(--base));
              width: calc(100% - 0.5 * var(--base));
              border-radius: calc(0.25 * var(--base));

            --media-range-track-background: var(--seethroughtBlack);
            --media-range-track-border-radius: calc(0.25 * var(--base));

            --media-time-range-buffered-color: color-mix(in srgb, var(--borderWhite) 50%, transparent);
            --media-range-bar-color: var(--media-accent-color);

            --media-range-thumb-background: var(--media-accent-color);
            --media-range-thumb-transition: opacity 0.1s linear;
            --media-range-thumb-opacity: 0;

            --preview-card-background: color-mix(in srgb, var(--background1) 50%, transparent);
            --media-preview-box-margin: 0 0 calc(0.35 * var(--base));
            --media-box-arrow-background: var(--preview-card-background);
            --media-box-arrow-width: calc(0.65 * var(--base));
            --media-box-arrow-height: calc(0.55 * var(--base));
          }

          .preview-card {
            position: relative;
            box-sizing: border-box;
            display: flex;
            width: calc(10 * var(--base));
            flex-direction: column;
            align-items: stretch;
            gap: calc(0.4 * var(--base));
            padding: calc(0.35 * var(--base));
            overflow: hidden;
            color: var(--text1);
            background: var(--preview-card-background);
            border: 0;
            border-radius: calc(0.8 * var(--base));
            -webkit-backdrop-filter: var(--player-glass-filter);
            backdrop-filter: var(--player-glass-filter);
          }

          .preview-card media-preview-thumbnail {
            width: 100%;
            min-width: calc(9.3 * var(--base));
            max-width: calc(9.3 * var(--base));
            min-height: calc(5.23 * var(--base));
            max-height: calc(5.23 * var(--base));
            overflow: hidden;
            background: color-mix(in srgb, var(--background1) 35%, transparent);
            border-radius: calc(0.55 * var(--base));
          }

          .preview-card media-preview-chapter-display {
            --media-text-background: transparent;
            --media-control-padding: 0 calc(0.25 * var(--base));
            --media-font-size: calc(0.62 * var(--base));
            --media-text-content-height: 1.25;
            box-sizing: border-box;
            width: 100%;
            min-height: calc(1.8 * var(--base));
            text-align: center;
            white-space: normal;
          }

          .preview-card media-preview-time-display {
            --media-text-background: var(--background2);
            --media-text-color: var(--text1);
            --media-control-padding: calc(0.15 * var(--base)) calc(0.3 * var(--base));
            --media-font-size: calc(0.6 * var(--base));
            --media-font-weight: 600;
            --media-text-content-height: 1.2;
            position: absolute;
            top: calc(0.6 * var(--base));
            left: calc(0.6 * var(--base));
            z-index: 1;
            border-radius: calc(0.25 * var(--base));
            font-variant-numeric: tabular-nums;
            pointer-events: none;
          }

          /* Media Chrome keeps the last title and aria-valuetext during fade-out,
             but removes mediapreviewchapter immediately on pointer leave. */
          .preview-card media-preview-chapter-display:not([aria-valuetext]) {
            display: none;
          }
        </style>
        <media-time-range>
          <div class="preview-card" slot="preview">
            <media-preview-thumbnail mediacontroller="media-controller"></media-preview-thumbnail>
            <media-preview-time-display mediacontroller="media-controller"></media-preview-time-display>
            <media-preview-chapter-display mediacontroller="media-controller"></media-preview-chapter-display>
          </div>
          <div slot="preview" part="arrow" aria-hidden="true"></div>
        </media-time-range>

      <!-- Settings Menu -->
      <style>
        media-settings-menu {
          --media-menu-icon-height: 20px;
          --media-menu-item-icon-height: 20px;
          --media-settings-menu-min-width: calc(10 * var(--base));
          --media-menu-transform-in: translateY(0) scale(1);
          --media-menu-transform-out: translateY(4px) scale(.97);
          --player-menu-fade: opacity 120ms var(--player-controls-ease), transform 120ms var(--player-controls-ease);
          --player-menu-resize: 220ms var(--player-controls-ease);
          --media-menu-transition-in: visibility 0s, var(--player-menu-fade),
            min-width var(--player-menu-resize), min-height var(--player-menu-resize), left var(--player-menu-resize);
          --media-menu-transition-out: var(--player-menu-fade), visibility 0s 120ms;
          transform-origin: bottom right;
          padding-block: calc(0.15 * var(--base));
          background-color: var(--player-glass-menu);
          -webkit-backdrop-filter: var(--player-glass-filter);
          backdrop-filter: var(--player-glass-filter);
          will-change: transform, opacity, height;
          border: 0;
          margin-right: 18px;
          margin-bottom: 8px;
          border-radius: 24px;
          z-index: 20;
          user-select: none;
        }

        media-settings-menu::part(container) {
          transition: transform var(--player-menu-resize);
        }
        @media (prefers-reduced-motion: reduce) {
          media-settings-menu {
            --player-menu-fade: opacity 0s;
            --player-menu-resize: 0s;
            --media-menu-transition-out: none;
          }
        }

        media-settings-menu-item,
        media-chrome-menu-item,
        [role='menu']::part(menu-item) {
          --media-icon-color: var(--_primary-color);
          margin-inline: calc(0.45 * var(--base));
          height: calc(1.6 * var(--base));
          font-size: calc(0.6 * var(--base));
          font-weight: 400;
          padding: 0;
          padding-left: calc(0.5 * var(--base));
          padding-right: calc(0.2 * var(--base));
          box-sizing: border-box;
          overflow: hidden;
          border-radius: 999px !important;
          border: 0;
          text-shadow: none;
          flex-shrink: 0;
          transition: background-color .2s ease;
        }

        [slot='submenu']::part(back button) {
          font-size: calc(0.6 * var(--base));
          box-sizing: border-box;
          display: flex;
          align-items: center;
          width: 100%;
          height: calc(1.6 * var(--base));
          padding: 0 calc(0.5 * var(--base));
          line-height: 1;
          transition: background .2s ease;
        }

        [slot='submenu']::part(back button):hover{
          background: color-mix(in srgb, var(--borderWhite) 10%, transparent);
        }

        media-settings-menu-item:hover {
          --media-icon-color: var(--_primary-color);
          color: var(--_primary-color);
          background: color-mix(in srgb, var(--borderWhite) 10%, transparent);

        }

        media-chrome-menu-item:hover,
        media-chrome-menu-item[aria-checked='true'] {
          --media-icon-color: var(--_primary-color);
          color: var(--_primary-color);
          background: color-mix(in srgb, var(--borderWhite) 10%, transparent);

        }

        /*
         * The settings menu fades its own items while a submenu is open by
         * inheriting --media-settings-menu-item-opacity: 0. Reset it on our
         * nested menu so Size, Text Color and Background remain readable.
         */
        .caption-settings-menu {
          --media-settings-menu-item-opacity: 1;
        }

        media-settings-menu-item:hover [slot='submenu']::part(menu-item),
        [slot='submenu']::part(back indicator) {
          --media-icon-color: var(--_primary-color);
        }

        media-settings-menu-item:hover [slot='submenu']::part(menu-item):hover {
          --media-icon-color: var(--_primary-color);
          color: var(--_primary-color);
          background: color-mix(in srgb, var(--borderWhite) 10%, transparent);

        }

        media-settings-menu-item[submenusize='0'] {
          display: none;
        }

        /* Also hide if only 'Auto' is added. */
        .quality-settings[submenusize='1'] {
          display: none;
        }

        /* Hide audio settings when there is only a single available track. */
        .audio-settings[submenusize='1'] {
          display: none;
        }
      </style>
      <media-settings-menu hidden anchor="auto">
        <media-settings-menu-item>
          Playback Speed
          <media-playback-rate-menu slot="submenu" hidden>
            <div slot="title">Playback Speed</div>
          </media-playback-rate-menu>
        </media-settings-menu-item>
        <media-settings-menu-item class="audio-settings">
          Audio Track
          <media-audio-track-menu slot="submenu" hidden>
            <div slot="title">Audio Track</div>
          </media-audio-track-menu>
        </media-settings-menu-item>
        <media-settings-menu-item class="quality-settings">
          Quality
          <media-rendition-menu slot="submenu" hidden>
            <div slot="title">Quality</div>
          </media-rendition-menu>
        </media-settings-menu-item>
        <media-settings-menu-item>
          Subtitles/CC
          <player-caption-language-menu slot="submenu" hidden>
            <div slot="title">Subtitles/CC</div>
          </player-caption-language-menu>
        </media-settings-menu-item>
        <media-settings-menu-item class="caption-settings-item">
          Subtitle Settings
          <media-chrome-menu class="caption-settings-menu" slot="submenu" hidden>
            <div slot="title">Subtitle Settings</div>
            <media-settings-menu-item class="caption-setting-item">
              Size
              <media-chrome-menu class="caption-size-menu" slot="submenu" hidden>
                <div slot="title">Subtitle Size</div>
                <media-chrome-menu-item type="radio" value="small" part="menu-item">Small</media-chrome-menu-item>
                <media-chrome-menu-item type="radio" value="medium" checked part="menu-item">Medium</media-chrome-menu-item>
                <media-chrome-menu-item type="radio" value="large" part="menu-item">Large</media-chrome-menu-item>
              </media-chrome-menu>
            </media-settings-menu-item>
            <media-settings-menu-item class="caption-setting-item">
              Text Color
              <media-chrome-menu class="caption-color-menu" slot="submenu" hidden>
                <div slot="title">Text Color</div>
                <media-chrome-menu-item type="radio" value="red" part="menu-item">Red</media-chrome-menu-item>
                <media-chrome-menu-item type="radio" value="blue" part="menu-item">Blue</media-chrome-menu-item>
                <media-chrome-menu-item type="radio" value="white" checked part="menu-item">White</media-chrome-menu-item>
                <media-chrome-menu-item type="radio" value="green" part="menu-item">Green</media-chrome-menu-item>
                <media-chrome-menu-item type="radio" value="purple" part="menu-item">Purple</media-chrome-menu-item>
              </media-chrome-menu>
            </media-settings-menu-item>
            <media-settings-menu-item class="caption-setting-item">
              Background
              <media-chrome-menu class="caption-background-menu" slot="submenu" hidden>
                <div slot="title">Background</div>
                <media-chrome-menu-item type="radio" value="transparent" part="menu-item">Transparent</media-chrome-menu-item>
                <media-chrome-menu-item type="radio" value="black" checked part="menu-item">Black</media-chrome-menu-item>
                <media-chrome-menu-item type="radio" value="white" part="menu-item">White</media-chrome-menu-item>
              </media-chrome-menu>
            </media-settings-menu-item>
          </media-chrome-menu>
        </media-settings-menu-item>
      </media-settings-menu>

      <!-- Control Bar -->
      <style>
        media-control-bar {
          position: absolute;
          /* Preserve button hit targets where the seek hit area overlaps. */
          z-index: 2;
          height: calc(2 * var(--base));
          line-height: calc(2 * var(--base));
          bottom: calc(0.5 * var(--base));
          left: calc(0.5 * var(--base));
          right: calc(0.5 * var(--base));
        }
      </style>
      <media-control-bar>
      <div style="display: flex; justify-content: space-between; width: 100%; align-items: center;">
        <div style="display: flex; width: 100%; align-items: center; gap: calc(0.2 * var(--base))">
          <div class="player-button-group play">
            <!-- Play/Pause -->
            <style>
              .media-button {
                border-radius: 50%;
                background-color: transparent;
                border: 0;
                transition: background-color 0.2s ease, transform 0.2s ease;
              }

              .media-button:hover {
                /* background-color: color-mix(in srgb, var(--borderWhite) 10%, transparent); */
                /*box-shadow: color-mix(in srgb, var(--background1) 30%, transparent) 0px 0px 5px; */
                /* hue-rotate(120deg) */
                background-color: color-mix(in srgb, var(--borderWhite) 10%, transparent);

              }

              media-play-button #icon-play {
                opacity: 0;
                transform-box: view-box;
                transform-origin: center center;
                transform: scale(0.88);
                transition: opacity 0.18s ease, transform 0.18s ease;
              }

              media-play-button[mediapaused] #icon-play {
                opacity: 1;
                transform: scale(1);
              }

              media-play-button #icon-pause {
                transform-origin: center center;
                transition: opacity 0.18s ease, transform 0.18s ease;
              }

              media-play-button:not([mediapaused]) #icon-pause {
                opacity: 1;
                transform: scale(1);
              }

              media-play-button[mediapaused] #icon-pause {
                opacity: 0;
                transform-box: view-box;
                transform: scale(0.88);
              }
            </style>
            <media-play-button mediapaused class="media-button custom-btn custom-play">
              <svg slot="icon" viewBox="0 0 24 24">
                <!-- <use class="svg-shadow" xlink:href="#icon-play"></use> -->
                <g>
                  <path id="icon-play" d="${playPath}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" />
                </g>
                <g id="icon-pause">
                  <path id="pause-left" d="${pauseLeftPath}" stroke="var(--borderWhite)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                  <path id="pause-right" d="${pauseRightPath}" stroke="var(--borderWhite)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                </g>
              </svg>
            </media-play-button>
          </div>
          <div class="player-button-group">
            <!-- Volume/Mute -->
            <style>
              media-mute-button {
                position: relative;
              }

              media-mute-button #high-vol-path {
                display: block;
              }

              media-mute-button #muted-path{
                display: none;
              }

              media-mute-button[mediavolumelevel='off'] #muted-path {
                display: block;
              }

              media-mute-button[mediavolumelevel='off'] #high-vol-path {
                display: none;
              }

              media-volume-range {
                transition: opacity .2s ease-in-out .1s;

                width: calc(3.4 * var(--base));
                height: calc(1.2 * var(--base));
                padding: 0;
                border-radius: calc(0.25 * var(--base));
                overflow: visible;
                flex-shrink: 0;
                opacity: 0;
                pointer-events: none;

                --media-range-bar-color: var(--media-accent-color);

                --media-range-padding-left: calc(0.25 * var(--base));
                --media-range-padding-right: calc(0.25 * var(--base));

                --media-volume-range-display: block;

                --media-range-track-width: calc(2.9 * var(--base));
                --media-range-track-height: calc(0.25 * var(--base));
                --media-range-track-border-radius: calc(0.25 * var(--base));

                --media-range-thumb-width: calc(0.35 * var(--base));
                --media-range-thumb-height: calc(0.35 * var(--base));
                --media-range-thumb-border-radius: 100%;
              }

              .media-volume-range-wrapper {
                display: flex;
                align-items: center;
                width: 0;
                overflow: hidden;
                transition: width .2s ease-in-out .1s, padding-inline .2s ease-in-out .1s;
                padding-inline: 0;
              }

              media-mute-button:hover + .media-volume-range-wrapper,
              media-mute-button:focus + .media-volume-range-wrapper,
              media-mute-button:focus-within + .media-volume-range-wrapper,
              .media-volume-range-wrapper:hover,
              .media-volume-range-wrapper:focus-within {
                width: calc(3.4 * var(--base));
                transition-delay: 0s;
                padding-inline: calc(0.3 * var(--base));
              }

              media-mute-button:hover + .media-volume-range-wrapper media-volume-range,
              media-mute-button:focus + .media-volume-range-wrapper media-volume-range,
              media-mute-button:focus-within + .media-volume-range-wrapper media-volume-range,
              .media-volume-range-wrapper:hover media-volume-range,
              .media-volume-range-wrapper:focus-within media-volume-range {
                opacity: 1;
                pointer-events: auto;
                transition-delay: 0s;
              }

              media-mute-button:hover ~ :is(media-time-display, #live-time-display),
              media-mute-button:focus ~ :is(media-time-display, #live-time-display),
              media-mute-button:focus-within ~ :is(media-time-display, #live-time-display),
              .media-volume-range-wrapper:hover ~ :is(media-time-display, #live-time-display),
              .media-volume-range-wrapper:focus-within ~ :is(media-time-display, #live-time-display) {
                margin-left: 0;
                transition-delay: 0s;
              }

              [keyboardcontrol] media-volume-range:focus {
                /* TODO: This appears to be creating a think outline */
                outline: 1px solid color-mix(in srgb, var(--accentBlue2) 90%, transparent);
              }

              /* When keyboard navigating the volume range and wrapper need to always be visible
                otherwise focus state can't land on it. This is ok when keyboard navigating because
                the hovering issues aren't a concern, unless you happen to be keyboard AND mouse navigating.
              */
              [keyboardcontrol] .media-volume-range-wrapper,
              [keyboardcontrol] .media-volume-range-wrapper:focus-within,
              [keyboardcontrol] .media-volume-range-wrapper:focus-within media-volume-range {
                visibility: visible;
              }
            </style>
            <media-mute-button class="media-button custom-btn">
              <use class="svg-shadow" xlink:href="#vol-paths"></use>
              <svg slot="icon" viewBox="0 0 24 24">
                <path d="M11.0438 5.91L7.04376 9.1125C6.81499 9.29837 6.54503 9.39765 6.26876 9.3975H5.18751C4.81844 9.39551 4.46392 9.57004 4.20236 9.88251C3.9408 10.195 3.79376 10.6196 3.79376 11.0625V12.9375C3.79376 13.3804 3.9408 13.805 4.20236 14.1175C4.46392 14.43 4.81844 14.6045 5.18751 14.6025H6.26876C6.54503 14.6024 6.81499 14.7016 7.04376 14.8875L11.0438 18.09C11.4708 18.4289 12.0182 18.4595 12.4697 18.1698C12.9212 17.8802 13.2039 17.3168 13.2063 16.7025V7.2975C13.2039 6.68318 12.9212 6.11983 12.4697 5.83016C12.0182 5.5405 11.4708 5.57115 11.0438 5.91Z" stroke="var(--borderWhite)" stroke-width="2"/>
                <g id="high-vol-path" clip-path="url(#clip1_2964_39)">
                  <path d="M16.5174 9.10336C18.1171 10.7031 18.1171 13.2968 16.5174 14.8966M18.6898 6.93091C21.4894 9.73047 21.4894 14.2695 18.6898 17.069" stroke="var(--borderWhite)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                </g>
                <g id="muted-path">
                  <path d="M17 10L21 14M21 10L17 14" stroke="var(--borderWhite)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                </g>
                <clipPath id="clip1_2964_39">
                  <rect width="12.2892" height="12.2892" fill="var(--borderWhite)" transform="translate(18.6898 3.31018) rotate(45)"/>
                </clipPath>
              </svg>
            </media-mute-button>
            <div class="media-volume-range-wrapper">
              <media-volume-range></media-volume-range>
            </div>

            <!-- Time Display -->
            <style>
              media-time-display, #live-time-display {
                transition: margin .2s ease-in-out .1s;
                position: relative;
                padding: calc(0.5 * var(--base));
                margin-left: calc(-0.7 * var(--base));
                font-size: calc(0.7 * var(--base));
                font-weight: 500;
                height: calc(1.5 * var(--base));
                border-radius: calc(0.5 * var(--base));
              }

              media-controller{
                --media-webkit-text-track-transform: translateY(calc(-1 * var(--base))) scale(1);
                --media-webkit-text-track-transition: transform 0.2s ease;
              }

              media-controller:is([mediapaused], :not([userinactive])){
                --media-webkit-text-track-transform: translateY(calc(-3.5 * var(--base))) scale(0.98);
              }

              media-controller:not([breakpointlg]) .currentChapter {
                display: none;
              }

              :host(:not([theateravailable])) media-controller:not([mediaisfullscreen]) .currentChapter {
                display: none;
              }
              media-controller[mediaisfullscreen]:not([breakpointlg]) .currentChapter p {
                display: none;
              }
              media-controller[mediaisfullscreen] .currentChapter,
              media-controller[breakpointlg] .currentChapter {
                display: inline-flex;
              }

              media-controller[breakpointmd] media-time-display:not([showduration]) {
                display: none;
              }

              media-controller:not([breakpointmd]) media-time-display[showduration] {
                display: none;
              }
            </style>
            <media-time-display></media-time-display>
            <media-time-display showduration></media-time-display>
            <span id="live-time-display" dir="ltr"></span>
          </div>

          <style>
            .player-button-group.liveIndicator { display: none; flex-shrink: 0; }
            :host([livestream]) .liveIndicator { display: inline-flex; }
            #live-time-display { display: none; box-sizing: border-box; flex-shrink: 0; white-space: nowrap; font-variant-numeric: tabular-nums; color: var(--playerText); align-items: center; }
            :host([livestream]) #live-time-display { display: inline-flex; }
            :host([livestream]) media-time-display { display: none !important; }
            :host([livestream]) .currentChapter { display: none !important; }
            :host([livestream]:not([dvr])) media-time-range,
            :host([livestream]:not([dvr])) media-seek-backward-button,
            :host([livestream]:not([dvr])) media-seek-forward-button { display: none; }
            .liveIndicator media-live-button {
              --media-live-button-icon-color: var(--text2);
              --media-live-button-indicator-color: var(--accentRed3);
              color: var(--text2);
              border-radius: inherit;
              box-sizing: border-box;
              height: calc(1.65 * var(--base));
              padding: 0 calc(0.6 * var(--base));
              line-height: 1;
              font-size: calc(0.7 * var(--base));
              font-weight: 600;
              white-space: nowrap;
            }
            .liveIndicator media-live-button[mediatimeislive]:not([mediapaused]) { color: var(--accentRed3); }
            #live-indicator-icon { display: inline-flex; align-items: center; }
            #live-indicator-icon svg { width: var(--base); height: var(--base); }
          </style>
          <div class="player-button-group liveIndicator">
            <media-live-button>
              <span slot="indicator" id="live-indicator-icon"></span>
              <span slot="text">LIVE</span>
            </media-live-button>
          </div>

          <div class="player-button-group currentChapter displayNone" role="button" tabindex="0" aria-label="{{chapterslabel}}">
            <style>
                media-current-chapter{
                  transition: background-color .2s ease-in-out, opacity .2s ease-in-out;
                  position: relative;
                  height: fit-content;
                  display: flex;
                  align-items: center;
                  gap: calc(0.2 * var(--base));
                  cursor: pointer;
                  border-radius: 9999px;
                  border: 0;
                }
                media-current-chapter:hover{
                  background: color-mix(in srgb, var(--borderWhite) 10%, transparent);

                }

              media-current-chapter p{
                display: block;
                align-items: center;
                margin: 0;
                font: var(--media-font, var(--media-font-weight, normal) var(--media-font-size, 14px) / var(--media-text-content-height, var(--media-control-height, 24px)) var(--media-font-family));
                font-size: calc(0.7 * var(--base));
                font-weight: 500;
                padding-left: calc(0.5 * var(--base));
                height: calc(1.65 * var(--base));
                line-height: 2.4;
                overflow: hidden;
                white-space: nowrap;
                text-overflow: ellipsis;
                min-width: 0;
                max-width: calc(10 * var(--base));
              }
            </style>
            <media-current-chapter id="media-current-chapter">
            <media-tooltip placement="top">Chapter</media-tooltip>
              <p></p>
              <svg width="20" height="20" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                <g clip-path="url(#clip0_2964_39)">
                <path d="M9 6L14.2929 11.2929C14.6834 11.6834 14.6834 12.3166 14.2929 12.7071L9 18" stroke="var(--borderWhite)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                </g>
                <defs>
              </svg>
            </media-current-chapter>
          </div>
        </div>

          <div class="player-button-group">
            <!-- Subtitles/CC Button -->
            <style>
              .player-button-group{
                display: flex;
                align-items: center;
                gap: calc(0.1 * var(--base));
                background-color: var(--player-glass-surface);
                -webkit-backdrop-filter: var(--player-glass-filter);
                backdrop-filter: var(--player-glass-filter);
                border-radius: 9999px;
                border: 0;
                padding: calc(0.2 * var(--base));
              }

              .player-button-group.play {
                /* padding-inline: 0px; */
                /* margin-right: calc(0.4 * var(--base)); */
              }

              .player-button-group media-tooltip{
                opacity: 0;
                transition: opacity .3s;
              }

              .player-button-group.currentChapter:hover media-tooltip{
                opacity: 1;
              }

              media-theater-mode-button:hover media-tooltip{
                opacity: 1;
              }

              media-captions-button {
                position: relative;
              }

              media-controller:not([breakpointmd]) media-captions-button {
                display: none;
              }

              media-captions-button svg :is(path, rect) {
                stroke: none;
                fill: var(--_primary-color);
              }

              /* Disble the captions button when no subtitles are available */
              media-captions-button:not([mediasubtitleslist]) svg {
                opacity: 0.3;
              }

              media-captions-button #cc-underline {
                opacity: 1;
              }

              media-captions-button[mediasubtitleslist][aria-checked='true'] #cc-underline {
                opacity: 1;
              }

              media-captions-button #cc-underline {
                transition: clip-path 0.15s ease-out;
              }

              media-captions-button #cc-underline {
                clip-path: inset(0 100% 0 0);
              }

              media-captions-button[aria-checked='true'] #cc-underline {
                clip-path: inset(0 0 0 0);
              }
            </style>
            <media-captions-button class="media-button custom-btn">
              <svg slot="icon" viewBox="0 0 24 24">
                <use class="svg-shadow" xlink:href="#cc-icon"></use>
                <g id="cc-icon">
                  <path d="M11.2804 9.12926H9.72923C9.66957 8.79782 9.55853 8.50615 9.39613 8.25426C9.23372 8.00237 9.03486 7.78859 8.79954 7.61293C8.56422 7.43726 8.30072 7.30469 8.00906 7.2152C7.7207 7.12571 7.41412 7.08097 7.08931 7.08097C6.50266 7.08097 5.97733 7.22846 5.51332 7.52344C5.05262 7.81842 4.68803 8.25095 4.41957 8.82102C4.15442 9.3911 4.02184 10.0871 4.02184 10.9091C4.02184 11.7377 4.15442 12.437 4.41957 13.0071C4.68803 13.5772 5.05427 14.008 5.51829 14.2997C5.9823 14.5914 6.50432 14.7372 7.08434 14.7372C7.40584 14.7372 7.71076 14.6941 7.99911 14.608C8.29078 14.5185 8.55427 14.3875 8.7896 14.2152C9.02492 14.0429 9.22378 13.8324 9.38619 13.5838C9.55191 13.3319 9.66625 13.0436 9.72923 12.7188L11.2804 12.7237C11.1975 13.2242 11.0368 13.6849 10.7981 14.1058C10.5628 14.5234 10.2595 14.8847 9.88832 15.1896C9.52042 15.4912 9.09949 15.7249 8.62553 15.8906C8.15157 16.0563 7.63453 16.1392 7.0744 16.1392C6.19277 16.1392 5.40726 15.9304 4.71786 15.5128C4.02847 15.0919 3.48491 14.4903 3.08718 13.7081C2.69277 12.9259 2.49556 11.9929 2.49556 10.9091C2.49556 9.82197 2.69442 8.88897 3.09215 8.11008C3.48988 7.32789 4.03344 6.72798 4.72283 6.31037C5.41223 5.88944 6.19608 5.67898 7.0744 5.67898C7.61464 5.67898 8.11843 5.75687 8.58576 5.91264C9.0564 6.0651 9.47899 6.29048 9.85352 6.58878C10.228 6.88376 10.5379 7.24503 10.7832 7.67258C11.0285 8.09683 11.1942 8.58239 11.2804 9.12926ZM21.5753 9.12926H20.0241C19.9645 8.79782 19.8535 8.50615 19.6911 8.25426C19.5286 8.00237 19.3298 7.78859 19.0945 7.61293C18.8591 7.43726 18.5956 7.30469 18.304 7.2152C18.0156 7.12571 17.709 7.08097 17.3842 7.08097C16.7976 7.08097 16.2723 7.22846 15.8082 7.52344C15.3475 7.81842 14.983 8.25095 14.7145 8.82102C14.4493 9.3911 14.3168 10.0871 14.3168 10.9091C14.3168 11.7377 14.4493 12.437 14.7145 13.0071C14.983 13.5772 15.3492 14.008 15.8132 14.2997C16.2772 14.5914 16.7992 14.7372 17.3793 14.7372C17.7008 14.7372 18.0057 14.6941 18.294 14.608C18.5857 14.5185 18.8492 14.3875 19.0845 14.2152C19.3198 14.0429 19.5187 13.8324 19.6811 13.5838C19.8468 13.3319 19.9612 13.0436 20.0241 12.7188L21.5753 12.7237C21.4924 13.2242 21.3317 13.6849 21.093 14.1058C20.8577 14.5234 20.5545 14.8847 20.1832 15.1896C19.8153 15.4912 19.3944 15.7249 18.9205 15.8906C18.4465 16.0563 17.9295 16.1392 17.3693 16.1392C16.4877 16.1392 15.7022 15.9304 15.0128 15.5128C14.3234 15.0919 13.7798 14.4903 13.3821 13.7081C12.9877 12.9259 12.7905 11.9929 12.7905 10.9091C12.7905 9.82197 12.9893 8.88897 13.3871 8.11008C13.7848 7.32789 14.3284 6.72798 15.0178 6.31037C15.7071 5.88944 16.491 5.67898 17.3693 5.67898C17.9096 5.67898 18.4134 5.75687 18.8807 5.91264C19.3513 6.0651 19.7739 6.29048 20.1484 6.58878C20.523 6.88376 20.8329 7.24503 21.0781 7.67258C21.3234 8.09683 21.4891 8.58239 21.5753 9.12926Z" fill="var(--borderWhite)"/>
                  <rect id="cc-underline" x="3" y="21" width="18" height="2" rx="1" />
                </g>
              </svg>
            </media-captions-button>

            <!-- Settings Menu Button -->
            <style>
              media-settings-menu-button svg {
                transition: transform 0.1s cubic-bezier(0.4, 0, 1, 1);
                transform: rotateZ(0deg);
              }
              media-settings-menu-button[aria-expanded='true'] svg {
                transform: rotateZ(45deg);
              }
            </style>
            <media-settings-menu-button class="media-button custom-btn">
              <svg slot="icon" viewBox="0 0 24 24">
                <use class="svg-shadow" xlink:href="#settings-icon"></use>
                <path d="M9.98532 6.06614C10.1887 5.15106 11.0003 4.5 11.9377 4.5H12.0623C12.9997 4.5 13.8114 5.15106 14.0147 6.06614L14.1258 6.56613C14.6768 6.78182 15.1869 7.07889 15.6414 7.44254L16.1315 7.28829C17.0257 7.00685 17.9953 7.38421 18.464 8.19602L18.5264 8.30397C18.9951 9.11578 18.837 10.1442 18.1462 10.7778L17.7681 11.1247C17.8111 11.4102 17.8333 11.7025 17.8333 12C17.8333 12.2975 17.8111 12.5898 17.7681 12.8753L18.1462 13.2222C18.837 13.8558 18.9951 14.8842 18.5264 15.696L18.464 15.804C17.9953 16.6158 17.0257 16.9931 16.1315 16.7117L15.6414 16.5575C15.1869 16.9211 14.6768 17.2182 14.1258 17.4339L14.0147 17.9339C13.8114 18.8489 12.9997 19.5 12.0623 19.5H11.9377C11.0003 19.5 10.1887 18.8489 9.98532 17.9339L9.87421 17.4339C9.32327 17.2182 8.81313 16.9211 8.35859 16.5574L7.86848 16.7117C6.97432 16.9931 6.00467 16.6158 5.53597 15.804L5.47365 15.696C5.00495 14.8842 5.16298 13.8558 5.85378 13.2221L6.23191 12.8753C6.18895 12.5898 6.16668 12.2975 6.16668 12C6.16668 11.7025 6.18895 11.4102 6.23192 11.1247L5.85379 10.7778C5.16299 10.1442 5.00496 9.11578 5.47366 8.30397L5.53598 8.19603C6.00468 7.38422 6.97433 7.00686 7.86849 7.28829L8.35859 7.44255C8.81314 7.07889 9.32327 6.78183 9.87421 6.56613L9.98532 6.06614Z" stroke="var(--borderWhite)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                <path d="M12.8333 12C12.8333 12.4602 12.4602 12.8333 12 12.8333C11.5398 12.8333 11.1667 12.4602 11.1667 12C11.1667 11.5398 11.5398 11.1667 12 11.1667C12.4602 11.1667 12.8333 11.5398 12.8333 12Z" stroke="var(--borderWhite)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </media-settings-menu-button>

            <!-- Airplay Button -->
            <media-airplay-button class="media-button custom-btn">
              <svg viewBox="0 0 24 24" aria-hidden="true" slot="icon">
                <g clip-path="url(#clip0_2964_39)">
                <path d="M6 17H5C3.89543 17 3 16.1046 3 15V7C3 5.89543 3.89543 5 5 5H19C20.1046 5 21 5.89543 21 7V15C21 16.1046 20.1046 17 19 17H18M8 20L12 15L16 20H8Z" stroke="var(--borderWhite)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                </g>
                <defs>
              </svg>
            </media-airplay-button>

            <!-- Cast Button -->
            <media-cast-button class="media-button custom-btn">
              <svg slot="icon" viewBox="0 0 24 24">
                <use class="svg-shadow" xlink:href="#cast-icon"></use>
                <g id="cast-icon">
                  <path d="M3.75 5.58337H18.25C19.3546 5.58337 20.25 6.4788 20.25 7.58337V16.4167C20.25 17.5213 19.3546 18.4167 18.25 18.4167H15.6667M8.33333 18.4167C8.33333 15.8854 6.28131 13.8334 3.75 13.8334M12 18.4167C12 13.8604 8.30635 10.1667 3.75 10.1667M3.75 17.9584C3.75 18.2115 3.9552 18.4167 4.20833 18.4167C4.46146 18.4167 4.67617 18.1992 4.55462 17.9772C4.47041 17.8233 4.34336 17.6963 4.18953 17.6121C3.96749 17.4905 3.75 17.7052 3.75 17.9584Z" stroke="var(--borderWhite)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                </g>
              </svg>
            </media-cast-button>

            <style>
              .custom-btn {
                display: flex;
                align-items: center;
                justify-content: center;
                width: calc(2 * var(--base));
                height: calc(1.65 * var(--base));
                cursor: pointer;
                border-radius: 9999px;
                transition: opacity .12s ease, box-shadow .2s ease;
              }

              .custom-btn:hover {
                background: color-mix(in srgb, var(--borderWhite) 10%, transparent);
              }

              .custom-btn svg {
                width: calc(1.15 * var(--base));
                height: calc(1.15 * var(--base));
                fill: none;
                stroke: var(--_primary-color);
                stroke-width: 1;
                stroke-linecap: round;
                stroke-linejoin: round;
              }
              .custom-btn.custom-play{
                width: calc(1.65 * var(--base));
                height: calc(1.65 * var(--base));
              }
              .custom-btn.custom-play svg {
                width: calc(1.25 * var(--base));
                height: calc(1.25 * var(--base));
              }
            </style>
            <media-theater-mode-button id="media-theater-mode-button">
              <media-tooltip placement="top">Theater mode</media-tooltip>
              <button type="button" class="media-button custom-btn" aria-label="Theater mode">
                <svg width="24" height="24" viewBox="0 0 24 24" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path fill-rule="evenodd" clip-rule="evenodd" d="M2 7C2 5.89543 2.89543 5 4 5H20C21.1046 5 22 5.89543 22 7V17C22 18.1046 21.1046 19 20 19H4C2.89543 19 2 18.1046 2 17V7Z" stroke="var(--borderWhite)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                  <path d="M9.33333 9.33325L6 11.9999L9.33333 14.6666M14.6667 14.6666L18 11.9999L14.6667 9.33325" stroke="var(--borderWhite)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
                </svg>
              </button>
            </media-theater-mode-button>

            <!-- Fullscreen Button -->
            <style>
              /* Having trouble getting @property to work in the shadow dom
                to clean this up. Like https://codepen.io/luwes/pen/oNRyZyx */

              media-fullscreen-button .fs-arrow {
                translate: 0% 0%;
              }
              media-fullscreen-button:hover .fs-arrow {
                translate: -3% -3%;
                transition: translate 0.18s ease;
              }

              media-theater-mode-button {
                position: relative;
                display: flex;
              }

              /* media-controller:not([breakpointxl]) media-theater-mode-button { */
              /*   display: none; */
              /* } */

              /* media-controller[breakpointxl] media-theater-mode-button { */
              /*   display: flex; */
              /* } */

              media-fullscreen-button:hover #fs-enter-top,
              media-fullscreen-button:hover #fs-exit-bottom {
                translate: 3% -3%;
                transition: translate 0.18s ease;
              }

              media-fullscreen-button:hover #fs-enter-bottom,
              media-fullscreen-button:hover #fs-exit-top {
                translate: -3% 3%;
                transition: translate 0.18s ease;
              }
            </style>
            <media-fullscreen-button class="media-button custom-btn">
              <svg slot="enter" viewBox="0 0 24 24">
                <use class="svg-shadow" xlink:href="#fs-enter-paths"></use>
                <path d="M5 15.5V17C5 18.1046 5.89543 19 7 19H8.5M19 15.5V17C19 18.1046 18.1046 19 17 19H15.5M5 8.5V7C5 5.89543 5.89543 5 7 5H8.5M19 8.5V7C19 5.89543 18.1046 5 17 5H15.5" stroke="var(--borderWhite)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
              <svg slot="exit" viewBox="0 0 24 24">
                <use class="svg-shadow" xlink:href="#fs-exit-paths"></use>
                <path d="M8.50001 19.0001L8.50001 17.5001C8.50001 16.3956 7.60458 15.5001 6.50001 15.5001H5.00001M15.5 19.0001V17.5001C15.5 16.3956 16.3954 15.5001 17.5 15.5001L19 15.5001M8.5 5.00012L8.5 6.50012C8.5 7.60469 7.60457 8.50012 6.5 8.50012L5 8.50012M15.5 5.00015L15.5 6.50015C15.5 7.60472 16.3954 8.50015 17.5 8.50015L19 8.50015" stroke="var(--borderWhite)" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/>
              </svg>
            </media-fullscreen-button>
          </div>
        </div>
      </media-control-bar>
    </media-controller>

  `;
}

class MediaTheaterModeButton extends HTMLElement {
  keepSpaceOnButton(event) {
    // Let the focused button handle Space before the player's play/pause shortcut.
    if (event.key === " ") event.stopPropagation();
  }

  async toggleTheaterMode() {
    const fromFullscreen = !!document.fullscreenElement;
    if (fromFullscreen) {
      try { await document.exitFullscreen(); } catch { return; }
    }
    window.dispatchEvent(new CustomEvent("theater-mode", { detail: { fromFullscreen } }));
  }

  connectedCallback() {
    const button = this.querySelector("button");
    button?.addEventListener("click", this.toggleTheaterMode);
    button?.addEventListener("keydown", this.keepSpaceOnButton);
  }
}
// Hot reload can evaluate this module again while the browser registry persists.
if (globalThis.customElements && !globalThis.customElements.get('media-theater-mode-button')) {
  globalThis.customElements.define('media-theater-mode-button', MediaTheaterModeButton);
}

class MediaCurrentChapter extends HTMLElement {
  // Media Chrome delivers both properties when chapters load and when the player seeks.
  set mediaChaptersCues(cues) {
    this.cues = cues ?? [];
    this.updateChapter();
  }

  set mediaCurrentTime(seconds) {
    this.seconds = seconds;
    this.updateChapter();
  }

  updateChapter() {
    const control = this.parentElement;
    if (!control) return;
    const cues = this.cues ?? [];
    control.classList.toggle("displayNone", !cues.length);
    const index = cues.findIndex(cue => this.seconds >= cue.startTime && this.seconds < cue.endTime);
    const label = index >= 0 ? `${index + 1}/${cues.length} ${cues[index].text}` : control.getAttribute("aria-label");
    const title = this.querySelector("p");
    if (title && title.textContent !== label) title.textContent = label;
  }

  disconnectedCallback() {
    this.listeners?.abort();
  }

  connectedCallback() {
    const chapterControl = this.parentElement;
    const controller = this.closest("media-controller");
    if (!chapterControl || !controller) return;
    this.listeners = new window.AbortController();
    const { signal } = this.listeners;
    this.updateChapter();

    const openChapterMenu = () => {
      if (document.fullscreenElement) {
        const panel = controller.querySelector(".fullscreen-chapters");
        if (!panel || panel.open) return;
        const keepPanelKeys = event => event.stopPropagation();
        panel.onkeydown = panel.onkeyup = keepPanelKeys;
        const list = panel.querySelector(".chapter-panel-list");
        const theme = this.getRootNode().host;
        const images = JSON.parse(theme.getAttribute("chapterimages") || "{}");
        const poster = theme.getAttribute("chapterposter");
        list.replaceChildren();
        for (const cue of this.cues ?? []) {
          const row = document.createElement("button");
          row.type = "button";
          const time = document.createElement("time");
          const seconds = Math.floor(cue.startTime);
          time.textContent = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
          const image = document.createElement("img");
          image.alt = "";
          image.decoding = "async";
          const src = images[cue.startTime] || poster;
          if (src) image.src = src;
          if (poster && src !== poster) image.addEventListener("error", () => { image.src = poster; }, { once: true });
          const info = document.createElement("span");
          const title = document.createElement("strong");
          title.textContent = cue.text;
          info.append(title, time);
          row.append(image, info);
          if (this.seconds >= cue.startTime && this.seconds < cue.endTime) row.setAttribute("aria-current", "true");
          row.onclick = () => {
            controller.dispatchEvent(new CustomEvent("mediaseekrequest", { detail: cue.startTime, bubbles: true, composed: true }));
            panel.close();
          };
          list.append(row);
        }
        panel.querySelector(".chapter-panel-heading button").onclick = () => panel.close();
        const onExit = () => { if (!document.fullscreenElement && panel.open) panel.close(); };
        document.addEventListener("fullscreenchange", onExit, { signal });
        panel.addEventListener("close", () => {
          document.removeEventListener("fullscreenchange", onExit);
          chapterControl.focus({ preventScroll: true });
        }, { once: true });
        panel.showModal();
        list.querySelector("[aria-current]")?.scrollIntoView({ block: "nearest" });
        return;
      }
      window.dispatchEvent(new CustomEvent('open-chapter-menu', { bubbles: true, composed: true }));
    };

    chapterControl.addEventListener("click", openChapterMenu, { signal });
    chapterControl.addEventListener("keydown", (event) => {
      if (event.key !== "Enter" && event.key !== " ") return;
      event.preventDefault();
      event.stopPropagation();
      openChapterMenu();
    }, { signal });
  }
}
if (globalThis.customElements && !globalThis.customElements.get('media-current-chapter')) {
  globalThis.customElements.define('media-current-chapter', MediaCurrentChapter);
}

const CAPTION_PREFERENCES_KEY = 'optiflowz-caption-preferences';
const CAPTION_PREFERENCES_EVENT = 'optiflowz-caption-preferences-change';
const DEFAULT_CAPTION_PREFERENCES = {
  size: 'medium',
  color: 'white',
  background: 'black',
};
const CAPTION_PREFERENCE_VALUES = {
  size: ['small', 'medium', 'large'],
  color: ['red', 'blue', 'white', 'green', 'purple'],
  background: ['transparent', 'black', 'white'],
};

function readCaptionPreferences() {
  try {
    const stored = JSON.parse(globalThis.localStorage?.getItem(CAPTION_PREFERENCES_KEY) || '{}');
    return Object.fromEntries(
      Object.entries(DEFAULT_CAPTION_PREFERENCES).map(([key, fallback]) => [
        key,
        CAPTION_PREFERENCE_VALUES[key].includes(stored[key]) ? stored[key] : fallback,
      ]),
    );
  } catch {
    return { ...DEFAULT_CAPTION_PREFERENCES };
  }
}

function saveCaptionPreferences(preferences) {
  try {
    globalThis.localStorage?.setItem(CAPTION_PREFERENCES_KEY, JSON.stringify(preferences));
  } catch {
    // Preferences still apply for the current page when storage is unavailable.
  }

  globalThis.dispatchEvent(
    new CustomEvent(CAPTION_PREFERENCES_EVENT, { detail: preferences }),
  );
}

class MediaThemeOptiflowzElement extends MediaThemeElement {
  static template = template;

  connectedCallback() {
    super.connectedCallback();

    const controller = this.shadowRoot?.querySelector('media-controller');
    const settingsButton = this.shadowRoot?.querySelector('media-settings-menu-button');
    const captionPreferenceMenus = [
      ['size', this.shadowRoot?.querySelector('.caption-size-menu')],
      ['color', this.shadowRoot?.querySelector('.caption-color-menu')],
      ['background', this.shadowRoot?.querySelector('.caption-background-menu')],
    ];
    const captionPreferenceCleanups = [];
    const captionPreferences = readCaptionPreferences();

    this.shadowRoot
      ?.querySelectorAll('.caption-settings-item, .caption-setting-item')
      .forEach((item) => {
        const openSubmenu = () => {
          const submenu = item.querySelector(':scope > [slot="submenu"]');
          if (submenu?.hidden) submenu.hidden = false;
        };
        item.addEventListener('click', openSubmenu);
        captionPreferenceCleanups.push(() => {
          item.removeEventListener('click', openSubmenu);
        });
      });

    captionPreferenceMenus.forEach(([key, menu]) => {
      if (!menu) return;
      menu.value = captionPreferences[key];

      const handlePreferenceChange = () => {
        const preferences = {
          ...readCaptionPreferences(),
          [key]: menu.value,
        };
        saveCaptionPreferences(preferences);
      };

      menu.addEventListener('change', handlePreferenceChange);
      captionPreferenceCleanups.push(() => {
        menu.removeEventListener('change', handlePreferenceChange);
      });
    });

    const closeSettingsMenu = () => {
      if (!settingsButton) return;
      if (settingsButton.getAttribute('aria-expanded') !== 'true') return;
      settingsButton.dispatchEvent(new MouseEvent('click', { bubbles: true, composed: true }));
    };

    const handleFocusOut = () => {
      requestAnimationFrame(() => {
        const active = this.shadowRoot?.activeElement || globalThis.document?.activeElement;
        if (active && controller.contains(active)) return;
        closeSettingsMenu();
      });
    };

    controller?.addEventListener('mouseleave', closeSettingsMenu);
    controller?.addEventListener('focusout', handleFocusOut);

    const observer = new MutationObserver(() => {
      if (controller?.hasAttribute('userinactive')) {
        closeSettingsMenu();
      }
    });

    if (controller) {
      observer.observe(controller, { attributes: true, attributeFilter: ['userinactive'] });
    }

    this._cleanupSettingsMenu = () => {
      controller?.removeEventListener('mouseleave', closeSettingsMenu);
      controller?.removeEventListener('focusout', handleFocusOut);
      captionPreferenceCleanups.forEach((cleanup) => cleanup());
      observer.disconnect();
    };
  }

  disconnectedCallback() {
    super.disconnectedCallback?.();
    this._cleanupSettingsMenu?.();
  }
}

if (globalThis.customElements && !globalThis.customElements.get('media-theme-optiflowz-theme')) {
  globalThis.customElements.define('media-theme-optiflowz-theme', MediaThemeOptiflowzElement);
}

export default MediaThemeOptiflowzElement;
