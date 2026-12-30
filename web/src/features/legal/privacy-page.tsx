import { CONTACT_EMAIL } from '../../lib/site-config';
import { LegalLayout } from './legal-layout';

export const PrivacyPage = () => (
  <LegalLayout
    pageTitle="Chính sách bảo mật"
    heading="Chính sách bảo mật"
    updatedAt="30/12/2026"
    siblingLink={{ to: '/terms', label: 'Xem Điều khoản sử dụng' }}
  >
    <p className="max-w-[68ch] text-pretty text-ink">
      TravelBag tôn trọng quyền riêng tư của bạn. Trang này giải thích rõ những
      dữ liệu ứng dụng thu thập, cách dữ liệu được sử dụng để phục vụ chuyến đi
      nhóm và các biện pháp bảo vệ thông tin của bạn.
    </p>

    <section className="space-y-2.5">
      <h2 className="font-display text-xl font-medium tracking-[-0.015em] text-ink">
        1. Thông tin chúng tôi thu thập
      </h2>
      <ul className="max-w-[68ch] list-disc space-y-1.5 ps-5">
        <li>
          <span className="font-medium text-ink">Thông tin tài khoản:</span> địa
          chỉ email đăng ký, mật khẩu (được mã hoá một chiều trước khi lưu), tên
          hiển thị, ảnh đại diện và lời giới thiệu bạn tự cập nhật.
        </li>
        <li>
          <span className="font-medium text-ink">Dữ liệu chuyến đi:</span> tên
          chuyến đi, lịch trình theo ngày, địa điểm dừng chân, danh sách thành
          viên, checklist hành lý, khoản chi tiêu, ngân sách, ảnh kỷ niệm và
          thông tin vé đặt chỗ (mã đặt chỗ, tệp PDF hoặc ảnh vé) mà bạn hoặc
          nhóm tải lên.
        </li>
        <li>
          <span className="font-medium text-ink">Dữ liệu kỹ thuật:</span> nhật
          ký lỗi cơ bản để khắc phục sự cố và dữ liệu lưu đệm cục bộ (PWA) trên
          trình duyệt giúp bạn xem lịch trình khi ngoại tuyến.
        </li>
      </ul>
    </section>

    <section className="space-y-2.5">
      <h2 className="font-display text-xl font-medium tracking-[-0.015em] text-ink">
        2. Mục đích sử dụng dữ liệu
      </h2>
      <ul className="max-w-[68ch] list-disc space-y-1.5 ps-5">
        <li>
          Xác thực đăng nhập, gửi email đặt lại mật khẩu và gửi thông báo về lời
          mời kết bạn, lời mời chuyến đi hoặc đề xuất chỉnh sửa lịch trình.
        </li>
        <li>
          Đồng bộ lịch trình, bản đồ, chi tiêu và kho vé theo thời gian thực
          giữa các thành viên trong cùng chuyến đi.
        </li>
        <li>
          Tra cứu dự báo thời tiết, quãng đường và thời gian di chuyển dựa trên
          toạ độ các địa điểm bạn thêm vào lịch trình.
        </li>
      </ul>
    </section>

    <section className="space-y-2.5">
      <h2 className="font-display text-xl font-medium tracking-[-0.015em] text-ink">
        3. Phạm vi chia sẻ và bảo mật
      </h2>
      <p className="max-w-[68ch] text-pretty">
        Nội dung chuyến đi — bao gồm lịch trình, chi tiêu, ảnh kỷ niệm và tệp
        vé/mã PNR — chỉ hiển thị cho những thành viên đã tham gia chuyến đi đó.
        Tệp ảnh và tệp vé được truy cập qua đường dẫn ký tạm thời có thời hạn.
        TravelBag không bán, cho thuê hoặc chia sẻ dữ liệu cá nhân của bạn cho
        mục đích quảng cáo.
      </p>
    </section>

    <section className="space-y-2.5">
      <h2 className="font-display text-xl font-medium tracking-[-0.015em] text-ink">
        4. Dịch vụ bên thứ ba
      </h2>
      <p className="max-w-[68ch] text-pretty">
        Để hiển thị bản đồ, gợi ý địa điểm, ước lượng tuyến đường, dự báo thời
        tiết và lưu trữ tệp đính kèm, ứng dụng kết nối với các nhà cung cấp hạ
        tầng như OpenStreetMap, Google Places, OSRM, Open-Meteo và Cloudflare
        R2. Các dịch vụ này chỉ nhận thông tin tối thiểu cần thiết cho từng yêu
        cầu (chẳng hạn từ khoá tìm địa điểm hoặc toạ độ điểm dừng).
      </p>
    </section>

    <section className="space-y-2.5">
      <h2 className="font-display text-xl font-medium tracking-[-0.015em] text-ink">
        5. Quyền của bạn và liên hệ
      </h2>
      <p className="max-w-[68ch] text-pretty">
        Bạn có thể tự chỉnh sửa hồ sơ, xoá ảnh, xoá tệp vé hoặc rời khỏi chuyến
        đi bất cứ lúc nào trong ứng dụng. Nếu bạn muốn yêu cầu xoá tài khoản
        hoặc có câu hỏi liên quan đến dữ liệu cá nhân, vui lòng liên hệ qua
        email{' '}
        <a
          href={`mailto:${CONTACT_EMAIL}`}
          className="font-medium text-accent underline decoration-accent/30 underline-offset-2 transition-colors hover:text-accent-hover"
        >
          {CONTACT_EMAIL}
        </a>
        .
      </p>
    </section>
  </LegalLayout>
);
