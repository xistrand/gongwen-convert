from __future__ import annotations
import os
import zipfile
from docx import Document
from lxml import etree

BASE = os.path.join(os.path.dirname(__file__), "fixtures")
W_NS = "http://schemas.openxmlformats.org/wordprocessingml/2006/main"


def save_basic_docx(path: str, paragraphs: list[str], add_table: bool = False):
    os.makedirs(os.path.dirname(path), exist_ok=True)
    doc = Document()
    for p in paragraphs:
        doc.add_paragraph(p)
    if add_table:
        tbl = doc.add_table(rows=2, cols=2)
        tbl.cell(0, 0).text = "项目"
        tbl.cell(0, 1).text = "数量"
        tbl.cell(1, 0).text = "公文样例"
        tbl.cell(1, 1).text = "2026"
    doc.save(path)


def create_dirty_docx(path: str):
    """生成含真实批注 XML + 合并单元格表格 + 隐藏底纹的脏文档（测试 G3 / P5）。"""
    os.makedirs(os.path.dirname(path), exist_ok=True)
    tmp_path = path + ".tmp"
    doc = Document()
    doc.add_paragraph("关于开展2026年度检察业务规范化专项检查的通知")
    doc.add_paragraph("一、工作目标")
    doc.add_paragraph("各部门应于2026年7月1日前完成自查，确保数据准确率为100%。")
    tbl = doc.add_table(rows=2, cols=3)
    tbl.cell(0, 0).merge(tbl.cell(0, 1))
    tbl.cell(0, 0).text = "合并表头"
    tbl.cell(0, 2).text = "备注"
    tbl.cell(1, 0).text = "第一检察部"
    tbl.cell(1, 1).text = "已完成"
    tbl.cell(1, 2).text = "含批注"
    doc.save(tmp_path)

    # 注入真实 comments.xml 与非白色 w:shd 隐藏底纹
    with zipfile.ZipFile(tmp_path, "r") as zin, zipfile.ZipFile(path, "w", zipfile.ZIP_DEFLATED) as zout:
        for item in zin.infolist():
            data = zin.read(item.filename)
            if item.filename == "word/document.xml":
                root = etree.fromstring(data)
                p_list = root.xpath(".//w:body/w:p", namespaces={"w": W_NS})
                if len(p_list) >= 3:
                    pPr = p_list[2].find(f"{{{W_NS}}}pPr")
                    if pPr is None:
                        pPr = etree.Element(f"{{{W_NS}}}pPr")
                        p_list[2].insert(0, pPr)
                    shd = etree.SubElement(pPr, f"{{{W_NS}}}shd")
                    shd.set(f"{{{W_NS}}}val", "clear")
                    shd.set(f"{{{W_NS}}}color", "auto")
                    shd.set(f"{{{W_NS}}}fill", "FFF2CC")
                data = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)
            elif item.filename == "[Content_Types].xml":
                root = etree.fromstring(data)
                ov = etree.SubElement(root, "{http://schemas.openxmlformats.org/package/2006/content-types}Override")
                ov.set("PartName", "/word/comments.xml")
                ov.set("ContentType", "application/vnd.openxmlformats-officedocument.wordprocessingml.comments+xml")
                data = etree.tostring(root, xml_declaration=True, encoding="UTF-8", standalone=True)
            zout.writestr(item, data)

        comments_xml = (
            '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>'
            '<w:comments xmlns:w="http://schemas.openxmlformats.org/wordprocessingml/2006/main">'
            '<w:comment w:id="0" w:author="审核人"><w:p><w:r><w:t>请核实本项截止时间</w:t></w:r></w:p></w:comment>'
            "</w:comments>"
        )
        zout.writestr("word/comments.xml", comments_xml.encode("utf-8"))
    os.remove(tmp_path)


def main():
    # 1. standard / clean 样本
    standard_paras = [
        "关于进一步加强规范化公文办理工作的通知",
        "一、总体要求",
        "（一）坚持统一标准",
        "1.严格执行版面格式",
        "（1）用纸及版心参数。公文用纸采用国际标准A4型纸，尺寸为210mm×297mm，每面排22行、每行排28字。",
        "附件：1.公文办理自查清单",
        "某某单位办公室",
        "2026年7月1日",
        "（此件公开发布）",
        "附件1",
        "公文办理自查清单",
        "一、检查重点",
        "重点检查页边距、字号、数字Times New Roman及奇偶页码。",
    ]
    save_basic_docx(os.path.join(BASE, "standard", "doc_basic.docx"), standard_paras)
    save_basic_docx(os.path.join(BASE, "clean", "doc_clean.docx"), standard_paras)

    # 2. typos 样本（用于验证 G2：纯格式零篡改 + 纠偏 100% 留痕）
    typo_paras = [
        "  关于认真贯彻落实2026年度全系统公文处理标准化和精细化管理工作实施方案的通知  ",
        "一. 加强组织领导",
        "(一) 明确责任分工",
        "1、落实专人审核机制，确保各项任务在2026年07月01日前全部落实到位。",
        "某某单位办公室",
        "2026年07月01日",
    ]
    save_basic_docx(os.path.join(BASE, "typos", "doc_typos.docx"), typo_paras)

    # 3. dirty 样本（用于验证 G3：脏元素预检召回 + 双轨兜底）
    create_dirty_docx(os.path.join(BASE, "dirty", "doc_dirty.docx"))

    # 4. 20 页压测样本（约 10,000 字，用于验证 G4 转换耗时）
    bench_paras = ["关于2026年度综合业务数据统计与规范化分析报告"]
    chunk = (
        "在2026年第一季度至第四季度期间，各业务条线严格按照公文处理标准推进各项专项工作，"
        "累计受理并办结各类事项1280件，同比提升15.6%，所有材料均按A4标准版心156mm×225mm、"
        "每面22行每行28字要求完成归档与核验。"
    )
    for sec in range(1, 9):
        bench_paras.append(f"一、第{sec}部分重点工作进展")
        for sub in range(1, 14):
            bench_paras.append(f"{sub}.{chunk}")
    bench_paras.extend(["某某单位办公室", "2026年12月30日"])
    save_basic_docx(os.path.join(BASE, "bench_20pages.docx"), bench_paras)
    print("Fixtures generated successfully under:", BASE)


if __name__ == "__main__":
    main()
