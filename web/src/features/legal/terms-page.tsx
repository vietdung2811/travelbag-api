import { CONTACT_EMAIL } from '../../lib/site-config';
import { LegalLayout } from './legal-layout';

export const TermsPage = () => (
  <LegalLayout
    pageTitle="Điều khoản sử dụng"
    heading="Điều khoản sử dụng"
    updatedAt="30/12/2026"
    siblingLink={{ to: '/privacy', label: 'Xem Chính sách bảo mật' }}
  >
    <p className="max-w-[68ch] text-pretty text-ink">
      Khi tạo tài khoản hoặc sử dụng TravelBag, bạn đồng ý tuân thủ các điều
      khoản dưới đây nhằm giữ môi trường lập kế hoạch du lịch an toàn và ổn định
      cho mọi nhóm người dùng.
    </p>

    <section className="space-y-2.5">
      <h2 className="font-display text-xl font-medium tracking-[-0.015em] text-ink">
        1. Tài khoản và trách nhiệm bảo mật
      </h2>
      <p className="max-w-[68ch] text-pretty">
        Bạn cần cung cấp địa chỉ email hợp lệ khi đăng ký để nhận thông báo quan
        trọng và khôi phục mật khẩu khi cần. Bạn chịu trách nhiệm giữ bí mật mật
        khẩu và các thao tác thực hiện dưới tài khoản của mình.
      </p>
    </section>

    <section className="space-y-2.5">
      <h2 className="font-display text-xl font-medium tracking-[-0.015em] text-ink">
        2. Nội dung bạn tải lên và chia sẻ
      </h2>
      <p className="max-w-[68ch] text-pretty">
        Bạn giữ quyền sở hữu đối với toàn bộ lịch trình, ảnh kỷ niệm, ghi chú và
        tệp vé đặt chỗ tải lên TravelBag. Bạn cam kết không đăng tải nội dung vi
        phạm pháp luật, xâm phạm quyền riêng tư hay bản quyền của người khác,
        hoặc tải lên tệp chứa mã độc gây ảnh hưởng tới hệ thống.
      </p>
    </section>

    <section className="space-y-2.5">
      <h2 className="font-display text-xl font-medium tracking-[-0.015em] text-ink">
        3. Cộng tác nhóm và chia sẻ chi phí
      </h2>
      <ul className="max-w-[68ch] list-disc space-y-1.5 ps-5">
        <li>
          Chủ chuyến đi có quyền mời hoặc xoá thành viên, phân quyền chỉnh sửa,
          chốt lịch trình theo ngày và phê duyệt đề xuất thay đổi.
        </li>
        <li>
          Tính năng ngân sách và chia tiền trong TravelBag chỉ hỗ trợ ghi chép
          và tính toán công nợ tham khảo nội bộ trong nhóm. TravelBag không thực
          hiện chuyển khoản hay đóng vai trò trung gian thanh toán.
        </li>
      </ul>
    </section>

    <section className="space-y-2.5">
      <h2 className="font-display text-xl font-medium tracking-[-0.015em] text-ink">
        4. Thông tin tham khảo từ bên thứ ba
      </h2>
      <p className="max-w-[68ch] text-pretty">
        Dữ liệu bản đồ, gợi ý địa điểm, ước tính quãng đường, thời gian di
        chuyển và thời tiết được tổng hợp từ các dịch vụ bên thứ ba nên chỉ mang
        tính tham khảo. Bạn nên đối chiếu lại tình hình giao thông, giờ mở cửa
        và điều kiện thời tiết thực tế trước khi khởi hành.
      </p>
    </section>

    <section className="space-y-2.5">
      <h2 className="font-display text-xl font-medium tracking-[-0.015em] text-ink">
        5. Thay đổi dịch vụ và liên hệ
      </h2>
      <p className="max-w-[68ch] text-pretty">
        TravelBag có thể cập nhật tính năng hoặc điều chỉnh điều khoản này khi
        ứng dụng phát triển; ngày cập nhật mới nhất luôn hiển thị ở đầu trang.
        Mọi thắc mắc hoặc góp ý xin gửi về{' '}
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
