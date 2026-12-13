import { NextRequest, NextResponse } from 'next/server';
import { getCallerFromRequest } from '@/server/utils/getCallerFromRequest';
import { VendorRepository } from '@/server/repositories/vendor.repository';

const vendorRepository = new VendorRepository();

export async function GET(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  const canView =
    caller.is_super_admin ||
    caller.permissions.includes('buku_besar_view') ||
    caller.permissions.includes('buku_besar_manage');
  if (!canView) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const idParam = searchParams.get('id');
    if (idParam) {
      const detail = await vendorRepository.getById(Number(idParam));
      if (!detail) {
        return NextResponse.json({ success: false, message: 'Vendor tidak ditemukan' }, { status: 404 });
      }
      return NextResponse.json({ success: true, data: detail });
    }

    const search = searchParams.get('search') || undefined;
    const kategori = searchParams.get('kategori') || undefined;
    const status = searchParams.get('status') || undefined;
    const includeInactive = searchParams.get('include_inactive') === 'true';

    const data = await vendorRepository.list({
      search,
      kategori,
      status,
      activeOnly: !includeInactive,
    });
    return NextResponse.json({ success: true, data });
  } catch (error) {
    console.error('[BukuBesarVendor] GET error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function POST(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  const canManage =
    caller.is_super_admin || caller.permissions.includes('buku_besar_manage');
  if (!canManage) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const body = await request.json();
    if (!body?.nama_vendor || !String(body.nama_vendor).trim()) {
      return NextResponse.json(
        { success: false, message: 'Nama vendor wajib diisi' },
        { status: 400 }
      );
    }

    const created = await vendorRepository.create(body, caller.user_id);
    return NextResponse.json({
      success: true,
      data: created,
      message: 'Vendor berhasil ditambahkan',
    });
  } catch (error) {
    console.error('[BukuBesarVendor] POST error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function PUT(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  const canManage =
    caller.is_super_admin || caller.permissions.includes('buku_besar_manage');
  if (!canManage) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const body = await request.json();
    const id = Number(body?.id);
    if (!id || !body?.nama_vendor || !String(body.nama_vendor).trim()) {
      return NextResponse.json(
        { success: false, message: 'ID dan nama vendor wajib diisi' },
        { status: 400 }
      );
    }

    const updated = await vendorRepository.update(id, body);
    if (!updated) {
      return NextResponse.json({ success: false, message: 'Vendor tidak ditemukan' }, { status: 404 });
    }
    return NextResponse.json({
      success: true,
      data: updated,
      message: 'Vendor berhasil diperbarui',
    });
  } catch (error) {
    console.error('[BukuBesarVendor] PUT error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}

export async function DELETE(request: NextRequest) {
  const caller = getCallerFromRequest(request);
  if (!caller) {
    return NextResponse.json({ success: false, message: 'Unauthorized' }, { status: 401 });
  }
  const canManage =
    caller.is_super_admin || caller.permissions.includes('buku_besar_manage');
  if (!canManage) {
    return NextResponse.json({ success: false, message: 'Forbidden' }, { status: 403 });
  }

  try {
    const { searchParams } = new URL(request.url);
    const id = Number(searchParams.get('id'));
    if (!id) {
      return NextResponse.json({ success: false, message: 'ID vendor wajib diisi' }, { status: 400 });
    }

    const deactivated = await vendorRepository.deactivate(id);
    if (!deactivated) {
      return NextResponse.json({ success: false, message: 'Vendor tidak ditemukan' }, { status: 404 });
    }
    return NextResponse.json({
      success: true,
      message: `Vendor "${deactivated.nama_vendor}" berhasil dinonaktifkan`,
    });
  } catch (error) {
    console.error('[BukuBesarVendor] DELETE error:', error);
    return NextResponse.json({ success: false, message: 'Internal Server Error' }, { status: 500 });
  }
}
