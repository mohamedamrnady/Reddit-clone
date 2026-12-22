import { Request, Response, NextFunction } from 'express';
import prisma from '../config/db.js';
import { listPosts } from '../services/post.service.js';
import type {
  UpdateProfileInput,
  SearchUsersQuery,
  UserCommentsQuery,
} from '../validations/auth.validation.js';
import type { UserPostsQuery } from '../validations/post.validation.js';

/*!
* @brief `GET /api/users/search?q=...&page=1&limit=10` — Paginated case-insensitive user search
*
* Matches substrings against both `username` and `displayName`.
* Runs `findMany` and `count` in parallel via `Promise.all` to keep latency to a single round-trip.
*/
export async function searchUsers(
  _request: Request,
  response: Response,
  next: NextFunction
): Promise<void> {
  try {
    // Coerced and defaulted by `validateQuery(searchUsersQuerySchema)`
    const { q, page, limit } = response.locals.validatedQuery as SearchUsersQuery;
    const skip = (page - 1) * limit;

    const where = {
      OR: [
        { username: { contains: q, mode: 'insensitive' as const } },
        { displayName: { contains: q, mode: 'insensitive' as const } },
      ],
    };

    const [users, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: {
          id: true,
          username: true,
          displayName: true,
          bio: true,
          avatarUrl: true,
          createdAt: true, // Never expose `email` or `passwordHash` in public search results
        },
        orderBy: { username: 'asc' },
        skip,
        take: limit,
      }),
      prisma.user.count({ where }),
    ]);

    const totalPages = Math.ceil(total / limit);

    response.status(200).json({
      users,
      pagination: {
        page,
        limit,
        total,
        totalPages,
        hasNextPage: page < totalPages,
        hasPrevPage: page > 1,
      },
    });
  } catch (error) {
    next(error);
  }
}

/*!
* @brief `GET /api/users/:username` — Public user profile lookup
*
* Uses `optionalAuth` so anonymous visitors can view profiles while logged-in owners
* receive `isOwnProfile: true` (which reveals the "Edit Profile" button in `ProfilePage`).
*/
export async function getUserProfile(
  request: Request<{ username: string }>,
  response: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { username } = request.params;

    // Case-insensitive lookup so `/u/Alice` and `/u/alice` resolve to the same profile
    const user = await prisma.user.findFirst({
      where: {
        username: { equals: username, mode: 'insensitive' },
      },
      select: {
        id: true,
        username: true,
        displayName: true,
        bio: true,
        avatarUrl: true,
        createdAt: true,
        _count: {
          select: {
            posts: { where: { status: 'ACTIVE' } },
            comments: { where: { status: 'ACTIVE' } },
          },
        },
        memberships: {
          orderBy: { joinedAt: 'desc' },
          select: {
            community: { select: { id: true, name: true, iconUrl: true } },
          },
        },
      },
    });

    if (!user) {
      response.status(404).json({ error: `User u/${username} not found` });
      return;
    }

    const { _count, memberships, ...profile } = user;

    // Karma = votes from other people on this user's posts and comments.
    // Everything starts with the author's own upvote, which shouldn't count.
    const [postKarma, commentKarma] = await Promise.all([
      prisma.postVote.aggregate({
        where: { post: { authorId: user.id, status: 'ACTIVE' }, userId: { not: user.id } },
        _sum: { value: true },
      }),
      prisma.commentVote.aggregate({
        where: { comment: { authorId: user.id, status: 'ACTIVE' }, userId: { not: user.id } },
        _sum: { value: true },
      }),
    ]);

    response.status(200).json({
      user: {
        ...profile,
        counts: {
          posts: _count.posts,
          comments: _count.comments,
          karma: (postKarma._sum.value ?? 0) + (commentKarma._sum.value ?? 0),
        },
        joinedCommunities: memberships.map((membership) => membership.community),
        isOwnProfile: request.user?.id === user.id, // Drives "Edit Profile" button visibility on the client
      },
    });
  } catch (error) {
    next(error);
  }
}

/*!
* @brief `GET /api/users/:username/posts` — Cursor-paginated posts authored by one user
*
* Delegates feed sorting and keyset pagination to `listPosts` scoped by `authorId`.
*/
export async function getUserPosts(
  request: Request<{ username: string }>,
  response: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { username } = request.params;
    const query = response.locals.validatedQuery as UserPostsQuery;

    const user = await prisma.user.findFirst({
      where: { username: { equals: username, mode: 'insensitive' } },
      select: { id: true },
    });

    if (!user) {
      response.status(404).json({ error: `User u/${username} not found` });
      return;
    }

    const result = await listPosts({
      sort: query.sort,
      t: query.t,
      cursor: query.cursor,
      limit: query.limit,
      viewerId: request.user?.id ?? null,
      authorId: user.id,
    });

    response.status(200).json(result);
  } catch (error) {
    next(error);
  }
}

/*!
* @brief `GET /api/users/:username/comments` — Cursor-paginated comments authored by one user
*
* Returns active comments newest-first alongside parent post & community metadata
* so `ProfilePage` can link each comment straight back to its discussion thread.
*/
export async function getUserComments(
  request: Request<{ username: string }>,
  response: Response,
  next: NextFunction
): Promise<void> {
  try {
    const { username } = request.params;
    const { cursor, limit } = response.locals.validatedQuery as UserCommentsQuery;
    const viewerId = request.user?.id ?? null;

    const user = await prisma.user.findFirst({
      where: { username: { equals: username, mode: 'insensitive' } },
      select: { id: true },
    });

    if (!user) {
      response.status(404).json({ error: `User u/${username} not found` });
      return;
    }

    const rows = await prisma.comment.findMany({
      where: { authorId: user.id, status: 'ACTIVE' },
      orderBy: [{ createdAt: 'desc' }, { id: 'desc' }],
      take: limit + 1,
      ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
      select: {
        id: true,
        postId: true,
        parentId: true,
        body: true,
        score: true,
        createdAt: true,
        editedAt: true,
        post: {
          select: {
            id: true,
            title: true,
            slug: true,
            community: {
              select: { id: true, name: true, iconUrl: true },
            },
          },
        },
      },
    });

    const hasMore = rows.length > limit;
    const page = hasMore ? rows.slice(0, limit) : rows;
    const nextCursor = hasMore ? page[page.length - 1].id : null;

    const votes =
      viewerId && page.length > 0
        ? await prisma.commentVote.findMany({
            where: {
              userId: viewerId,
              commentId: { in: page.map((c) => c.id) },
            },
            select: { commentId: true, value: true },
          })
        : [];
    const voteMap = new Map(votes.map((v) => [v.commentId, v.value]));

    const items = page.map((comment) => ({
      ...comment,
      myVote: voteMap.get(comment.id) ?? 0,
    }));

    response.status(200).json({ items, nextCursor });
  } catch (error) {
    next(error);
  }
}

/*!
* @brief `PATCH /api/users/me` — Update the authenticated user's own profile fields
*
* Protected by `requireAuth` and `validateBody(updateProfileSchema)`.
* Empty strings (`""`) are normalized to `null` so cleared fields don't leave blank strings in Postgres.
*/
export async function updateMyProfile(
  request: Request<unknown, unknown, UpdateProfileInput>,
  response: Response,
  next: NextFunction
): Promise<void> {
  try {
    const userId = request.user!.id; // Guaranteed non-null because `requireAuth` ran first
    const { displayName, bio, avatarUrl } = request.body;

    // Only include fields explicitly sent in the PATCH body so omitted fields stay untouched
    const updateData: {
      displayName?: string | null;
      bio?: string | null;
      avatarUrl?: string | null;
    } = {};

    if (displayName !== undefined) {
      updateData.displayName = displayName === '' ? null : displayName;
    }
    if (bio !== undefined) {
      updateData.bio = bio === '' ? null : bio;
    }
    if (avatarUrl !== undefined) {
      updateData.avatarUrl = avatarUrl === '' ? null : avatarUrl;
    }

    const updatedUser = await prisma.user.update({
      where: { id: userId },
      data: updateData,
      select: {
        id: true,
        username: true,
        email: true, // Safe to include here because the caller is updating their own account
        displayName: true,
        bio: true,
        avatarUrl: true,
        createdAt: true,
        updatedAt: true,
      },
    });

    response.status(200).json({ user: updatedUser });
  } catch (error) {
    next(error);
  }
}
