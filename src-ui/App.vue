<template>
  <div class="box">
    <video src="/1.mp4" controls class="video"></video>
    <textarea placeholder="在这里输入提示词" class="prompt"></textarea>
    <div class="btns">
      <el-button @click="state.showSettings = true" type="info" class="btn">参数设置</el-button>
      <el-button type="primary" class="btn">开始生成</el-button>
    </div>
  </div>
  <el-dialog v-model="state.showSettings" title="设置" width="95%" class="dialog">
    <el-form label-width="auto" class="form">
      <el-form-item label="最大内存" class="form-item">
        <el-input-number />
      </el-form-item>
      <el-form-item label="最大显存" class="form-item">
        <el-input-number />
      </el-form-item>
      <el-form-item label="视频宽" class="form-item">
        <el-input-number />
      </el-form-item>
      <el-form-item label="视频高" class="form-item">
        <el-input-number />
      </el-form-item>
      <el-form-item label="生成模式" class="form-item">
        <el-select placeholder="请选择生成模式">
          <el-option label="文生视频" />
          <el-option label="图生视频" />
          <el-option label="首尾帧" />
          <el-option label="全能参考" />
        </el-select>
      </el-form-item>
      <el-form-item label="加速模式" class="form-item">
        <el-select placeholder="请选择加速模式">
          <el-option label="PI 2步" />
          <el-option label="PIKA 2步" />
          <el-option label="无加速" />
        </el-select>
      </el-form-item>
      <el-form-item label="推理步数" class="form-item">
        <el-input-number />
      </el-form-item>
      <el-form-item label=" " class="form-item">
        <el-button>添加LORA</el-button>
      </el-form-item>
      <el-form-item label="LORA加载" class="form-item">
        <el-table :data="tableData" border empty-text="未加载">
          <el-table-column prop="date" label="名称" />
          <el-table-column prop="name" label="权重" />
          <el-table-column prop="name" label="操作" />
        </el-table>
      </el-form-item>
    </el-form>
    <template #footer>
      <el-button @click="state.showSettings = false">取消</el-button>
      <el-button type="primary" @click="state.showSettings = false">确定</el-button>
    </template>
  </el-dialog>
</template>

<script setup>
  import { reactive } from 'vue'

  const state = reactive({
    showSettings: false,
  })
</script>

<style>
  #app {
    padding: 10px;
    background-color: #eee;
  }
</style>

<style scoped>
  .box {
    height: 100%;
    border: 1px solid #aaa;
    padding: 10px;
    .video {
      width: 100%;
      height: 335px;
      border: 1px solid #aaa;
      background-color: #000;
      display: block;
    }
    .prompt {
      width: 100%;
      height: 250px;
      padding: 10px;
      border: 1px solid #aaa;
      outline: none;
      resize: none;
      display: block;
      margin-top: 10px;
    }
    .btn {
      width: 100%;
      display: block;
      margin: 0;
      margin-top: 10px;
    }
  }

  .dialog {
    .form {
      .form-item:last-child {
        margin-bottom: 0;
      }
    }
  }
</style>
