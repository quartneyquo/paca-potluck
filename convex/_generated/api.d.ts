/* eslint-disable */
/**
 * Generated `api` utility.
 *
 * THIS CODE IS AUTOMATICALLY GENERATED.
 *
 * To regenerate, run `npx convex dev`.
 * @module
 */

import type * as auth from "../auth.js";
import type * as characters from "../characters.js";
import type * as covers from "../covers.js";
import type * as crons from "../crons.js";
import type * as gmiImages from "../gmiImages.js";
import type * as gmiProvider from "../gmiProvider.js";
import type * as guestPhotos from "../guestPhotos.js";
import type * as guestRsvp from "../guestRsvp.js";
import type * as holidaySample from "../holidaySample.js";
import type * as hostAccess from "../hostAccess.js";
import type * as http from "../http.js";
import type * as luma from "../luma.js";
import type * as lumaAccounts from "../lumaAccounts.js";
import type * as lumaData from "../lumaData.js";
import type * as lumaModel from "../lumaModel.js";
import type * as lumaOAuth from "../lumaOAuth.js";
import type * as lumaOAuthData from "../lumaOAuthData.js";
import type * as lumaSecrets from "../lumaSecrets.js";
import type * as menuArt from "../menuArt.js";
import type * as menuImage from "../menuImage.js";
import type * as menuUpdates from "../menuUpdates.js";
import type * as model from "../model.js";
import type * as partiful from "../partiful.js";
import type * as partifulSeats from "../partifulSeats.js";
import type * as potlucks from "../potlucks.js";
import type * as replyModel from "../replyModel.js";
import type * as sharedCards from "../sharedCards.js";

import type {
  ApiFromModules,
  FilterApi,
  FunctionReference,
} from "convex/server";

declare const fullApi: ApiFromModules<{
  auth: typeof auth;
  characters: typeof characters;
  covers: typeof covers;
  crons: typeof crons;
  gmiImages: typeof gmiImages;
  gmiProvider: typeof gmiProvider;
  guestPhotos: typeof guestPhotos;
  guestRsvp: typeof guestRsvp;
  holidaySample: typeof holidaySample;
  hostAccess: typeof hostAccess;
  http: typeof http;
  luma: typeof luma;
  lumaAccounts: typeof lumaAccounts;
  lumaData: typeof lumaData;
  lumaModel: typeof lumaModel;
  lumaOAuth: typeof lumaOAuth;
  lumaOAuthData: typeof lumaOAuthData;
  lumaSecrets: typeof lumaSecrets;
  menuArt: typeof menuArt;
  menuImage: typeof menuImage;
  menuUpdates: typeof menuUpdates;
  model: typeof model;
  partiful: typeof partiful;
  partifulSeats: typeof partifulSeats;
  potlucks: typeof potlucks;
  replyModel: typeof replyModel;
  sharedCards: typeof sharedCards;
}>;

/**
 * A utility for referencing Convex functions in your app's public API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = api.myModule.myFunction;
 * ```
 */
export declare const api: FilterApi<
  typeof fullApi,
  FunctionReference<any, "public">
>;

/**
 * A utility for referencing Convex functions in your app's internal API.
 *
 * Usage:
 * ```js
 * const myFunctionReference = internal.myModule.myFunction;
 * ```
 */
export declare const internal: FilterApi<
  typeof fullApi,
  FunctionReference<any, "internal">
>;

export declare const components: {
  rateLimiter: import("@convex-dev/rate-limiter/_generated/component.js").ComponentApi<"rateLimiter">;
};
