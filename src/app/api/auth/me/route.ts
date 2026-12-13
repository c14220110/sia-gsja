import { NextRequest, NextResponse } from 'next/server';
import jwt from 'jsonwebtoken';
import { UserRepository } from '@/server/repositories/user.repository';
import { getJwtSecret } from '@/server/utils/jwt';

const userRepository = new UserRepository();

export async function GET(request: NextRequest) {
  try {
    const token = request.cookies.get('access_token')?.value;

    if (!token) {
      return NextResponse.json(
        { message: 'Not authenticated' },
        { status: 401 }
      );
    }

    // Verify token
    const decoded = jwt.verify(token, getJwtSecret()) as any;
    
    // Ngikutin muatan dari payload sebelumnya, kita kantongin user_id sama role_id nya
    // Comot nama aslinya dari pangkalan data
    const user = await userRepository.findById(decoded.user_id);
    const roles = await userRepository.getUserRoles(decoded.user_id);
    const activeRole = roles.find(r => r.role_id === decoded.role_id && r.satelit_id === decoded.satelit_id);
    
    // Tarik lagi izinnya biar presisi (jaga-jaga kalau pas-pasan aja ada update izin)
    const permissions = activeRole
      ? await userRepository.getRolePermissionNames(activeRole.role_id)
      : (decoded.permissions || []);

    return NextResponse.json(
      { 
        user_id: decoded.user_id,
        role_id: decoded.role_id,
        satelit_id: decoded.satelit_id,
        komisi_id: decoded.komisi_id ?? null,
        departemen_id: decoded.departemen_id ?? null,
        is_super_admin: decoded.is_super_admin,
        role_name: activeRole?.nama_role.replace(/_/g, ' ') || decoded.role_name?.replace(/_/g, ' ') || 'Unknown Role',
        satelit_name: activeRole?.nama_satelit || 'Unknown Satelit',
        komisi_name: activeRole?.nama_komisi ?? null,
        departemen_name: activeRole?.nama_departemen ?? null,
        email: user?.nama_lengkap || user?.username || user?.email || user?.pengguna_no_hp || `User ${decoded.user_id}`,
        real_email: user?.email || null,
        pengguna_no_hp: user?.pengguna_no_hp || null,
        username: user?.username || null,
        foto_url: user?.foto_url || null,
        jemaat_id: user?.jemaat_id || null,
        jemaat_nomor: user?.jemaat_nomor || null,
        no_hp: user?.no_hp || null,
        available_roles: roles,
        permissions,
      },
      { status: 200 }
    );
  } catch (error) {
    const response = NextResponse.json(
      { message: 'Invalid token' },
      { status: 401 }
    );
    response.cookies.delete('access_token');
    return response;
  }
}

// POST /api/auth/me → Keluar (sekarang udah gabung jadi satu rute ini)
export async function POST(request: NextRequest) {
  const response = NextResponse.json(
    { message: 'Logged out successfully' },
    { status: 200 }
  );
  response.cookies.delete('access_token');
  return response;
}
