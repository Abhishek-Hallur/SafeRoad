import { User } from '../models/User.js';
import { ApiError } from '../utils/ApiError.js';
import { asyncHandler } from '../utils/asyncHandler.js';
import { verifyAccessToken } from '../utils/tokens.js';

export const requireAuth = asyncHandler(async (req, _res, next) => {
  const header = req.headers.authorization;
  if (!header || !header.startsWith('Bearer ')) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Authentication token is required');
  }

  const token = header.slice(7).trim();
  let decoded;
  try {
    decoded = verifyAccessToken(token);
  } catch (err) {
    const isExpired = err?.name === 'TokenExpiredError';
    throw new ApiError(
      401,
      isExpired ? 'TOKEN_EXPIRED' : 'INVALID_TOKEN',
      isExpired ? 'Access token has expired' : 'Invalid authentication token'
    );
  }

  const user = await User.findById(decoded.sub)
    .select('_id name email role phone isActive driverMeta approvalStatus')
    .lean();

  if (!user || !user.isActive) {
    throw new ApiError(401, 'UNAUTHORIZED', 'Account is inactive or no longer exists');
  }

  const statusOnly = decoded.statusOnly || (user.approvalStatus && user.approvalStatus !== 'approved');
  if (statusOnly && !(req.method === 'GET' && req.path === '/approval-status')) {
    throw new ApiError(403, 'ACCOUNT_RESTRICTED', 'This account can only access its registration status until school staff completes the review');
  }

  req.user = user;
  next();
});
