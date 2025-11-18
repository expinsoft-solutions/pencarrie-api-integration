import type { NextApiResponse } from 'next';
import { withAuth, AuthenticatedRequest } from '../../../server/middleware/auth';
import User from '../../../server/models/User';

export default withAuth(async (req: AuthenticatedRequest, res: NextApiResponse) => {
  if (req.method !== 'GET') {
    return res.status(405).json({ error: 'Method not allowed' });
  }

  try {
    const user = await User.findByPk(parseInt(req.user.id));
    
    if (!user) {
      return res.status(404).json({ error: 'User not found' });
    }

    // Don't return password
    return res.status(200).json({
      id: user.id,
      email: user.email,
      name: user.name,
      createdAt: user.createdAt,
    });
  } catch (error) {
    console.error('Error fetching user profile:', error);
    return res.status(500).json({ error: 'Internal server error' });
  }
});

